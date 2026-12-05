import 'server-only'
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import type { PoolClient } from 'pg'
import type { DbOrder } from '../supabaseClient'
import { CommerceError } from '../commerce/errors'
import { integer, selections, text, uuid } from '../commerce/validation'
import type { Quote, QuotedItem, Supplier } from '../commerce/types'
import { calculateQuote } from '../commerce/pricing'
import { transaction } from './db'
import { commerceLock } from './catalog'
import { inventoryAmounts, quote, type InventoryAmount } from './quote'

export type CommerceOrder = DbOrder & {
  commerce_version: number; version: number; subtotal: number; shipping_total: number
  recipient_name: string; recipient_phone: string; recipient_address: string; admin_memo: string
  payment_status: string; inventory_state: string; expires_at: string
  access_token_hash: string; request_hash: string; idempotency_key: string
  payment_attempt_key: string | null; payment_locked_at: string | null
}
type StoredItem = {
  id: string; client_line_id: string; parent_item_id: string | null; kind: 'product' | 'addon'
  product_id: string; option_id: string | null; addon_id: string | null; product_name: string
  option_label: string; supplier_id: string; supplier_name: string; price: number; quantity: number
  inventory_kind: 'product' | 'option' | 'addon'; inventory_id: string
}
function hash(value: string) { return createHash('sha256').update(value).digest('hex') }
function tokenFor(order: Pick<CommerceOrder, 'id' | 'idempotency_key'>) {
  const secret = process.env.ORDER_ACCESS_SECRET
  if (!secret || secret.length < 32) throw new CommerceError('ACCESS_NOT_CONFIGURED', '주문 접근 키 설정이 필요합니다.', 503)
  return createHmac('sha256', secret).update(`order:${order.id}:${order.idempotency_key}`).digest('base64url')
}
export function authorizeOrder(order: CommerceOrder, request: Request) {
  const token = request.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{20,200})$/)?.[1]
  const actual = Buffer.from(hash(token ?? '')); const expected = Buffer.from(order.access_token_hash ?? '')
  if (!token || actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new CommerceError('ORDER_ACCESS_DENIED', '주문 접근 권한이 없습니다.', 403)
}
export function publicOrder(order: CommerceOrder) {
  const { access_token_hash, idempotency_key, request_hash, payment_attempt_key, payment_locked_at, ...safe } = order
  void access_token_hash; void idempotency_key; void request_hash; void payment_attempt_key; void payment_locked_at
  return safe
}
export function customerOrder(order: CommerceOrder) {
  const { admin_memo, ...safe } = publicOrder(order)
  void admin_memo
  return safe
}
export async function loadOrder(client: PoolClient, id: string, lock = false): Promise<CommerceOrder> {
  const order = (await client.query<CommerceOrder>(`SELECT * FROM public.orders WHERE id=$1 ${lock ? 'FOR UPDATE' : ''}`, [uuid(id)])).rows[0]
  if (!order) throw new CommerceError('NOT_FOUND', '주문을 찾을 수 없습니다.', 404)
  if (order.commerce_version !== 2) throw new CommerceError('LEGACY_ORDER', '기존 주문은 새 재고 수정 기능으로 변경할 수 없습니다.', 409)
  return order
}
export async function storedQuote(client: PoolClient, order: CommerceOrder): Promise<Quote> {
  const rows = (await client.query<StoredItem>('SELECT * FROM public.order_items WHERE order_id=$1 ORDER BY parent_item_id NULLS FIRST,id', [order.id])).rows
  const items: QuotedItem[] = rows.map(i => ({ lineId: i.client_line_id, parentLineId: rows.find(p => p.id === i.parent_item_id)?.client_line_id ?? null, kind: i.kind, productId: i.product_id, optionId: i.option_id, addonId: i.addon_id, productName: i.product_name, optionLabel: i.option_label, supplierId: i.supplier_id, supplierName: i.supplier_name, price: i.price, quantity: i.quantity, inventoryKind: i.inventory_kind, inventoryId: i.inventory_id }))
  const shippingGroups = (await client.query('SELECT * FROM public.order_shipping_groups WHERE order_id=$1 ORDER BY supplier_id', [order.id])).rows.map(g => ({ supplierId: g.supplier_id as string, supplierName: g.supplier_name as string, subtotal: g.subtotal as number, threshold: g.free_shipping_threshold as number, shippingFee: g.shipping_fee as number, remaining: Math.max(0, g.free_shipping_threshold - g.subtotal) }))
  return { items, shippingGroups, subtotal: order.subtotal, shippingTotal: order.shipping_total, total: order.total_price }
}
export async function writeQuote(client: PoolClient, orderId: string, result: Quote) {
  await client.query('DELETE FROM public.order_items WHERE order_id=$1', [orderId])
  await client.query('DELETE FROM public.order_shipping_groups WHERE order_id=$1', [orderId])
  const ids = new Map(result.items.map(item => [item.lineId, randomUUID()]))
  for (const item of result.items) await client.query('INSERT INTO public.order_items(id,order_id,product_id,product_name,quantity,price,kind,client_line_id,parent_item_id,option_id,addon_id,option_label,supplier_id,supplier_name,inventory_kind,inventory_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)', [ids.get(item.lineId), orderId, item.productId, item.productName, item.quantity, item.price, item.kind, item.lineId, item.parentLineId ? ids.get(item.parentLineId) : null, item.optionId, item.addonId, item.optionLabel, item.supplierId, item.supplierName, item.inventoryKind, item.inventoryId])
  for (const group of result.shippingGroups) await client.query('INSERT INTO public.order_shipping_groups(order_id,supplier_id,supplier_name,subtotal,free_shipping_threshold,shipping_fee) VALUES($1,$2,$3,$4,$5,$6)', [orderId, group.supplierId, group.supplierName, group.subtotal, group.threshold, group.shippingFee])
}
export async function adjustInventory(client: PoolClient, orderId: string, version: number, before: Map<string, InventoryAmount>, after: Map<string, InventoryAmount>, reason: string, actor: string) {
  const touchedProducts = new Set<string>()
  for (const key of Array.from(new Set([...Array.from(before.keys()), ...Array.from(after.keys())])).sort()) {
    const current = after.get(key) ?? before.get(key)!
    const delta = (before.get(key)?.quantity ?? 0) - (after.get(key)?.quantity ?? 0)
    if (!delta) continue
    const table = current.kind === 'product' ? 'products' : current.kind === 'option' ? 'product_options' : 'product_addons'
    const column = current.kind === 'product' ? 'quantity' : 'stock'
    const changed = await client.query(`UPDATE public.${table} SET ${column}=${column}+$2 WHERE id=$1 AND ${column}+$2 >= 0 RETURNING *`, [current.id, delta])
    if (!changed.rowCount) throw new CommerceError('INSUFFICIENT_STOCK', '재고가 부족하거나 상품이 삭제되었습니다.', 409)
    if (current.kind === 'option') touchedProducts.add(changed.rows[0].product_id)
    await client.query('INSERT INTO public.inventory_movements(order_id,order_version,inventory_kind,inventory_id,delta,reason,actor) VALUES($1,$2,$3,$4,$5,$6,$7)', [orderId, version, current.kind, current.id, delta, reason, actor])
  }
  for (const id of Array.from(touchedProducts)) await client.query('UPDATE public.products SET quantity=(SELECT COALESCE(sum(stock),0)::integer FROM public.product_options WHERE product_id=$1 AND is_active=true) WHERE id=$1', [id])
}
export async function audit(client: PoolClient, orderId: string, version: number, actor: string, before: unknown, after: unknown) {
  await client.query('INSERT INTO public.order_change_logs(order_id,order_version,actor,before_data,after_data) VALUES($1,$2,$3,$4::jsonb,$5::jsonb)', [orderId, version, actor, before == null ? null : JSON.stringify(before), JSON.stringify(after)])
}
export async function createOrder(input: Record<string, unknown>, idempotencyHeader: string | null) {
  const idempotencyKey = text(idempotencyHeader, 'Idempotency-Key', 100)
  if (!/^[A-Za-z0-9_-]{16,100}$/.test(idempotencyKey)) throw new CommerceError('INVALID_IDEMPOTENCY_KEY', '중복 방지 키는 16자 이상이어야 합니다.')
  const selected = selections(input.items)
  const customer = { name: text(input.customerName, '주문자명'), phone: text(input.customerPhone, '연락처', 30), address: text(input.customerAddress, '배송 주소', 1000), request: text(input.customerRequest ?? '', '배송 요청', 2000, true) }
  const recipient = { name: text(input.recipientName ?? customer.name, '수령인'), phone: text(input.recipientPhone ?? customer.phone, '수령인 연락처', 30), address: text(input.recipientAddress ?? customer.address, '수령인 주소', 1000) }
  const paymentMethod = input.paymentMethod
  if (paymentMethod !== 'bank' && paymentMethod !== 'card') throw new CommerceError('INVALID_PAYMENT_METHOD', '결제 방식을 확인해 주세요.')
  const requestHash = hash(JSON.stringify({ selected, customer, recipient, paymentMethod }))
  return transaction(async client => {
    await commerceLock(client)
    if (!(await client.query('SELECT active FROM public.commerce_runtime_config WHERE singleton=true')).rows[0]?.active) throw new CommerceError('CUTOVER_REQUIRED', 'DB 쓰기 경로 전환이 완료되지 않았습니다.', 503)
    const existing = (await client.query<CommerceOrder>('SELECT * FROM public.orders WHERE idempotency_key=$1 FOR UPDATE', [idempotencyKey])).rows[0]
    if (existing) {
      if (existing.request_hash !== requestHash) throw new CommerceError('IDEMPOTENCY_CONFLICT', '같은 요청 키로 다른 주문을 생성할 수 없습니다.', 409)
      return { order: customerOrder(existing), quote: await storedQuote(client, existing), accessToken: tokenFor(existing) }
    }
    const result = await quote(client, selected, true)
    if (input.expectedTotal !== undefined && integer(input.expectedTotal, '확인한 주문금액', 1) !== result.total) throw new CommerceError('PRICE_CHANGED', '상품 가격 또는 배송비가 변경되었습니다. 새 금액을 확인한 뒤 다시 주문해 주세요.', 409)
    if (result.total <= 0) throw new CommerceError('INVALID_TOTAL', '결제금액은 0원보다 커야 합니다.')
    const id = randomUUID(); const accessToken = tokenFor({ id, idempotency_key: idempotencyKey })
    const minutes = paymentMethod === 'card' ? 30 : 24 * 60
    const order = (await client.query<CommerceOrder>('INSERT INTO public.orders(id,customer_name,customer_phone,customer_address,customer_request,recipient_name,recipient_phone,recipient_address,total_price,subtotal,shipping_total,status,payment_method,payment_status,commerce_version,version,inventory_state,expires_at,access_token_hash,idempotency_key,request_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,\'pending\',2,1,\'reserved\',now()+($14::integer * interval \'1 minute\'),$15,$16,$17) RETURNING *', [id, customer.name, customer.phone, customer.address, customer.request, recipient.name, recipient.phone, recipient.address, result.total, result.subtotal, result.shippingTotal, paymentMethod === 'card' ? '결제대기' : '입금대기', paymentMethod, minutes, hash(accessToken), idempotencyKey, requestHash])).rows[0]
    await writeQuote(client, id, result)
    await adjustInventory(client, id, 1, new Map(), inventoryAmounts(result.items), 'order_created', 'customer')
    await audit(client, id, 1, 'customer', null, { order: publicOrder(order), quote: result })
    return { order: customerOrder(order), quote: result, accessToken }
  })
}
export function expectedVersion(input: Record<string, unknown>, order: CommerceOrder) {
  if (integer(input.version, '주문 버전', 1) !== order.version) throw new CommerceError('VERSION_CONFLICT', '다른 작업자가 주문을 수정했습니다. 다시 불러와 주세요.', 409)
}
function editable(order: CommerceOrder, allowExpiredCancellation = false) {
  if (order.deleted_at || order.inventory_state === 'released') throw new CommerceError('ORDER_NOT_EDITABLE', '삭제·취소·만료된 주문은 수정할 수 없습니다.', 409)
  if (order.payment_status === 'confirming' || order.payment_status === 'payment_review') throw new CommerceError('PAYMENT_IN_PROGRESS', '결제 확인 중인 주문입니다.', 409)
  if (!allowExpiredCancellation && order.inventory_state === 'reserved' && new Date(order.expires_at).getTime() <= Date.now()) throw new CommerceError('ORDER_EXPIRED', '결제 대기 시간이 만료되었습니다.', 409)
}
async function editQuote(client: PoolClient, input: Record<string, unknown>, order: CommerceOrder, old: Quote, lock: boolean) {
  if (input.items === undefined) return old
  const next = await quote(client, selections(input.items), lock, inventoryAmounts(old.items))
  // Keep prices of existing SKU lines; new SKUs use current catalog prices.
  for (const item of next.items) {
    const snapshot = old.items.find(i => i.inventoryKind === item.inventoryKind && i.inventoryId === item.inventoryId && i.supplierId === item.supplierId)
    if (snapshot) { item.price = snapshot.price; item.productName = snapshot.productName; item.optionLabel = snapshot.optionLabel }
  }
  const suppliers = (await client.query<Supplier>('SELECT * FROM public.suppliers WHERE id=ANY($1::uuid[])', [next.shippingGroups.map(g => g.supplierId)])).rows
  return calculateQuote(next.items, suppliers)
}
async function planOrderEdit(client: PoolClient, input: Record<string, unknown>, order: CommerceOrder, lock: boolean) {
    text(input.recipientName ?? order.recipient_name, '수령인')
    text(input.recipientPhone ?? order.recipient_phone, '수령인 연락처', 30)
    text(input.recipientAddress ?? order.recipient_address, '수령인 주소', 1000)
    text(input.adminMemo ?? order.admin_memo, '관리자 메모', 5000, true)
    const old = await storedQuote(client, order)
    let status = input.status === undefined ? order.status : text(input.status, '주문 상태', 30)
    if (!['입금대기', '결제대기', '결제완료', '정산대기', '배송중', '배송완료', '취소'].includes(status)) throw new CommerceError('INVALID_STATUS', '주문 상태를 확인해 주세요.')
    if (status === '취소' && input.items !== undefined) throw new CommerceError('CANCEL_ITEMS_CONFLICT', '취소와 상품 수정은 동시에 처리할 수 없습니다.')
    const next = status === '취소' ? old : await editQuote(client, input, order, old, lock)
    const method = input.paymentMethod === undefined ? order.payment_method : text(input.paymentMethod, '결제 방식', 30)
    if (!['bank', 'card'].includes(method ?? '')) throw new CommerceError('INVALID_PAYMENT_METHOD', '결제 방식을 확인해 주세요.')
    if (method !== order.payment_method && (order.payment_key || (order.payment_amount ?? 0) > 0)) throw new CommerceError('PAID_METHOD_LOCKED', '실제 결제가 기록된 주문의 결제 수단은 변경할 수 없습니다.', 409)
    let paidAmount = order.payment_amount ?? 0
    if (input.paymentStatus !== undefined) {
      if (!['pending', 'paid'].includes(String(input.paymentStatus))) throw new CommerceError('INVALID_PAYMENT_STATUS', '입금 대기 또는 입금 확인을 선택해 주세요.')
      if (method !== 'bank' || order.payment_key) throw new CommerceError('PG_STATUS_LOCKED', 'PG 결제 결과는 수동 변경할 수 없습니다.', 409)
      if (input.paymentStatus === 'paid') paidAmount = integer(input.paidAmount, '실제 누적 입금액', Math.max(1, paidAmount))
      else if (paidAmount > 0) throw new CommerceError('PAYMENT_ALREADY_RECORDED', '입금 기록을 대기 상태로 되돌릴 수 없습니다.', 409)
    }
    let paymentStatus = paidAmount === 0 ? 'pending' : paidAmount < next.total ? 'additional_payment_required' : paidAmount > next.total ? 'refund_required' : 'paid'
    if (status === '취소') paymentStatus = paidAmount > 0 ? 'refund_required' : 'cancelled'
    if (input.status === undefined && status === '결제완료' && paymentStatus !== 'paid') status = '정산대기'
    if ((status === '결제완료' || (input.status !== undefined && status !== order.status && ['배송중', '배송완료'].includes(status))) && paymentStatus !== 'paid') throw new CommerceError('UNSETTLED_PAYMENT', '결제금액 정산이 완료되어야 합니다.', 409)
    return { old, next, status, method, paidAmount, paymentStatus }
}
async function stockPreview(client: PoolClient, old: Quote, items: QuotedItem[]) {
  const before = inventoryAmounts(old.items), after = inventoryAmounts(items)
  const changes: import('../commerce/admin-orders').StockChange[] = []
  for (const key of Array.from(new Set([...Array.from(before.keys()), ...Array.from(after.keys())])).sort()) {
    const entry = after.get(key) ?? before.get(key)!
    const delta = (before.get(key)?.quantity ?? 0) - (after.get(key)?.quantity ?? 0)
    if (!delta) continue
    const table = entry.kind === 'product' ? 'products' : entry.kind === 'option' ? 'product_options' : 'product_addons'
    const column = entry.kind === 'product' ? 'quantity' : 'stock'
    const row = (await client.query('SELECT ' + column + ' AS available FROM public.' + table + ' WHERE id=$1', [entry.id])).rows[0]
    if (!row || row.available + delta < 0) throw new CommerceError('INSUFFICIENT_STOCK', '재고가 부족하거나 상품이 삭제되었습니다.', 409)
    const item = items.find(i => i.inventoryId === entry.id && i.inventoryKind === entry.kind) ?? old.items.find(i => i.inventoryId === entry.id && i.inventoryKind === entry.kind)!
    changes.push({ kind: entry.kind, id: entry.id, label: [item.productName, item.optionLabel].filter(Boolean).join(' '), available: row.available, delta, after: row.available + delta })
  }
  return changes
}
export async function adminQuote(id: string, input: Record<string, unknown>) {
  return transaction(async client => {
    const order = await loadOrder(client, id)
    expectedVersion(input, order); editable(order, input.status === '취소')
    const plan = await planOrderEdit(client, input, order, false)
    return { quote: plan.next, paymentDifference: plan.status === '취소' ? 0 - plan.paidAmount : plan.next.total - plan.paidAmount, paidAmount: plan.paidAmount, paymentStatus: plan.paymentStatus, status: plan.status, version: order.version, stockChanges: await stockPreview(client, plan.old, plan.status === '취소' ? [] : plan.next.items) }
  }, true)
}
export async function updateOrder(id: string, input: Record<string, unknown>, actor: string) {
  return transaction(async client => {
    await commerceLock(client)
    const order = await loadOrder(client, id, true)
    expectedVersion(input, order); editable(order, input.status === '취소')
    const { old, next, status, method, paidAmount, paymentStatus } = await planOrderEdit(client, input, order, true)
    const stockChanges = await stockPreview(client, old, status === '취소' ? [] : next.items)
    const version = order.version + 1
    await adjustInventory(client, id, version, inventoryAmounts(old.items), status === '취소' ? new Map() : inventoryAmounts(next.items), status === '취소' ? 'order_cancelled' : 'admin_edit', actor)
    if (status !== '취소' && input.items !== undefined) await writeQuote(client, id, next)
    const updated = (await client.query<CommerceOrder>('UPDATE public.orders SET expires_at=CASE WHEN payment_method IS DISTINCT FROM $6 AND $8::integer IS NULL THEN now()+CASE WHEN $6=\'card\' THEN interval \'30 minutes\' ELSE interval \'24 hours\' END ELSE expires_at END,recipient_name=$2,recipient_phone=$3,recipient_address=$4,admin_memo=$5,payment_method=$6,payment_status=$7,payment_amount=$8,status=$9,total_price=$10,subtotal=$11,shipping_total=$12,version=$13,inventory_state=$14 WHERE id=$1 RETURNING *', [id, text(input.recipientName ?? order.recipient_name, '수령인'), text(input.recipientPhone ?? order.recipient_phone, '수령인 연락처', 30), text(input.recipientAddress ?? order.recipient_address, '수령인 주소', 1000), text(input.adminMemo ?? order.admin_memo, '관리자 메모', 5000, true), method, paymentStatus, paidAmount || null, status, next.total, next.subtotal, next.shippingTotal, version, status === '취소' ? 'released' : paidAmount > 0 ? 'committed' : order.inventory_state])).rows[0]
    await audit(client, id, version, actor, { order: publicOrder(order), quote: old }, { order: publicOrder(updated), quote: next })
    return { order: publicOrder(updated), quote: next, paymentDifference: status === '취소' ? 0 - paidAmount : next.total - paidAmount, stockChanges }
  })
}
export async function cancelCustomerOrder(id: string, request: Request) {
  return transaction(async client => {
    await commerceLock(client)
    const order = await loadOrder(client, id, true)
    authorizeOrder(order, request)
    if (order.inventory_state === 'released') return { order: customerOrder(order) }
    if (order.payment_status !== 'pending' || order.payment_attempt_key || (order.payment_amount ?? 0) > 0) throw new CommerceError('PAYMENT_NOT_CANCELLABLE', '결제 결과 확인 중이거나 결제된 주문은 취소할 수 없습니다.', 409)
    const previous = await storedQuote(client, order)
    await adjustInventory(client, id, order.version + 1, inventoryAmounts(previous.items), new Map(), 'customer_cancelled', 'customer')
    const updated = (await client.query<CommerceOrder>("UPDATE public.orders SET status='취소',payment_status='cancelled',inventory_state='released',version=version+1 WHERE id=$1 RETURNING *", [id])).rows[0]
    await audit(client, id, updated.version, 'customer', customerOrder(order), customerOrder(updated))
    return { order: customerOrder(updated) }
  })
}
export async function expireOrders(limit = 100) {
  return transaction(async client => {
    await commerceLock(client)
    const orders = (await client.query<CommerceOrder>("SELECT * FROM public.orders WHERE commerce_version=2 AND inventory_state='reserved' AND payment_status='pending' AND expires_at <= now() ORDER BY expires_at LIMIT $1 FOR UPDATE", [limit])).rows
    for (const order of orders) {
      const old = await storedQuote(client, order)
      const version = order.version + 1
      await adjustInventory(client, order.id, version, inventoryAmounts(old.items), new Map(), 'order_expired', 'system')
      await client.query("UPDATE public.orders SET status='취소',payment_status='cancelled',inventory_state='released',version=$2 WHERE id=$1", [order.id, version])
      await audit(client, order.id, version, 'system', publicOrder(order), { reason: 'order_expired' })
    }
    return { expired: orders.length }
  })
}

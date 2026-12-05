import 'server-only'
import type { PoolClient } from 'pg'
import { CommerceError } from '../commerce/errors'
import { integer, text, uuid } from '../commerce/validation'
import { ORDER_STATUSES, type AdminOrder, type AdminOrderItem, type AdminOrderDetail } from '../commerce/admin-orders'
import type { Quote } from '../commerce/types'
import { transaction, database } from './db'
import { commerceLock } from './catalog'
import { adminQuote, updateOrder, storedQuote, publicOrder, audit, type CommerceOrder } from './orders'

async function read(client: PoolClient, id: string, lock = false) {
  const order = (await client.query<CommerceOrder>(`SELECT * FROM public.orders WHERE id=$1 ${lock ? 'FOR UPDATE' : ''}`, [uuid(id)])).rows[0]
  if (!order) throw new CommerceError('NOT_FOUND', '주문을 찾을 수 없습니다.', 404)
  if (order.commerce_version !== 2) {
    const note = (await client.query("SELECT after_data->>'admin_memo' AS memo FROM public.order_change_logs WHERE order_id=$1 AND after_data ? 'admin_memo' ORDER BY order_version DESC LIMIT 1", [order.id])).rows[0]
    if (note) order.admin_memo = note.memo ?? ''
  }
  return order
}
function legacyQuote(order: AdminOrder, items: AdminOrderItem[]): Quote {
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0)
  return { total: order.total_price, subtotal, shippingTotal: order.shipping_total ?? (items.length ? Math.max(0, order.total_price - subtotal) : 0), shippingGroups: [], items: items.map(i => ({ lineId: i.client_line_id ?? i.id, parentLineId: items.find(p => p.id === i.parent_item_id)?.client_line_id ?? null, kind: i.kind ?? 'product', productId: i.product_id, productName: i.product_name, price: i.price, quantity: i.quantity, optionId: i.option_id ?? null, addonId: i.addon_id ?? null, optionLabel: i.option_label ?? '', supplierId: i.supplier_id ?? '', supplierName: i.supplier_name ?? '기존 주문', inventoryId: i.product_id, inventoryKind: 'product' })) }
}
export async function adminOrderDetail(id: string): Promise<AdminOrderDetail> {
  return transaction(async client => {
    const order = await read(client, id)
    const items = order.commerce_version === 2 ? [] : (await client.query<AdminOrderItem>('SELECT * FROM public.order_items WHERE order_id=$1 ORDER BY id', [id])).rows
    return { order: publicOrder(order), quote: order.commerce_version === 2 ? await storedQuote(client, order) : legacyQuote(order, items), legacy: order.commerce_version !== 2 }
  }, true)
}
function legacyPlan(order: CommerceOrder, input: Record<string, unknown>) {
  if (integer(input.version, '주문 버전', 1) !== order.version) throw new CommerceError('VERSION_CONFLICT', '주문이 변경되었습니다. 다시 불러와 주세요.', 409)
  if (order.deleted_at) throw new CommerceError('ORDER_NOT_EDITABLE', '보관 중인 주문은 먼저 복원해 주세요.', 409)
  if (input.items !== undefined) throw new CommerceError('LEGACY_INVENTORY_REVIEW', '기존 주문의 상품 변경은 재고 이관 확인이 필요합니다.', 409)
  const status = input.status === undefined ? order.status : text(input.status, '주문 상태', 30)
  if (!(ORDER_STATUSES as readonly string[]).includes(status)) throw new CommerceError('INVALID_STATUS', '주문 상태를 확인해 주세요.')
  const method = input.paymentMethod === undefined ? order.payment_method ?? null : text(input.paymentMethod, '결제 방식', 30)
  if (input.paymentMethod !== undefined && !['bank', 'card'].includes(method ?? '')) throw new CommerceError('INVALID_PAYMENT_METHOD', '결제 방식을 확인해 주세요.')
  if (method !== order.payment_method && order.payment_method != null && (order.payment_key || (order.payment_amount ?? 0) > 0)) throw new CommerceError('PAID_METHOD_LOCKED', '결제 기록이 있는 주문의 결제 방식은 바꿀 수 없습니다.', 409)
  if (input.paymentMethod !== undefined && (order.payment_key || (order.payment_amount ?? 0) > 0) && method !== order.payment_method) throw new CommerceError('PAID_METHOD_LOCKED', '실제 결제 수단을 변경할 수 없습니다.', 409)
  let paidAmount = order.payment_amount ?? 0, paymentStatus = order.payment_status
  if (paidAmount > 0 && paymentStatus === 'pending') paymentStatus = paidAmount < order.total_price ? 'additional_payment_required' : paidAmount > order.total_price ? 'refund_required' : 'paid'
  if (input.paymentStatus !== undefined) {
    if (method !== 'bank' || order.payment_key) throw new CommerceError('PG_STATUS_LOCKED', 'PG 결제 결과는 수동 변경할 수 없습니다.', 409)
    if (!['pending', 'paid'].includes(String(input.paymentStatus))) throw new CommerceError('INVALID_PAYMENT_STATUS', '입금 상태를 확인해 주세요.')
    if (input.paymentStatus === 'pending' && paidAmount > 0) throw new CommerceError('PAYMENT_ALREADY_RECORDED', '기록된 입금액을 지울 수 없습니다.', 409)
    if (input.paymentStatus === 'paid') paidAmount = integer(input.paidAmount, '실제 누적 입금액', Math.max(1, paidAmount))
    paymentStatus = paidAmount === 0 ? 'pending' : paidAmount < order.total_price ? 'additional_payment_required' : paidAmount > order.total_price ? 'refund_required' : 'paid'
  }
  if (input.status === '취소') paymentStatus = paidAmount > 0 || order.payment_key || ['결제완료', '배송중', '배송완료'].includes(order.status) ? 'refund_required' : 'cancelled'
  if (input.status !== undefined && status !== order.status && ['결제완료', '배송중', '배송완료'].includes(status) && paymentStatus !== 'paid') throw new CommerceError('UNSETTLED_PAYMENT', '실제 결제 기록을 확인한 뒤 상태를 변경해 주세요.', 409)
  return { status, method, paidAmount, paymentStatus, name: text(input.recipientName ?? order.recipient_name ?? order.customer_name, '수령인'), phone: text(input.recipientPhone ?? order.recipient_phone ?? order.customer_phone, '연락처', 30), address: text(input.recipientAddress ?? order.recipient_address ?? order.customer_address, '주소', 1000), memo: text(input.adminMemo ?? order.admin_memo, '관리자 메모', 5000, true) }
}
async function isNewOrder(id: string) {
  const row = (await database().query('SELECT commerce_version FROM public.orders WHERE id=$1', [uuid(id)])).rows[0]
  if (!row) throw new CommerceError('NOT_FOUND', '주문을 찾을 수 없습니다.', 404)
  return row.commerce_version === 2
}
export async function previewAdminOrder(id: string, input: Record<string, unknown>) {
  if (await isNewOrder(id)) return adminQuote(id, input)
  return transaction(async client => {
    const order = await read(client, id), plan = legacyPlan(order, input)
    const items = (await client.query<AdminOrderItem>('SELECT * FROM public.order_items WHERE order_id=$1', [id])).rows
    return { quote: legacyQuote(order, items), paymentDifference: plan.status === '취소' ? 0 - plan.paidAmount : order.total_price - plan.paidAmount, paidAmount: plan.paidAmount, paymentStatus: plan.paymentStatus, status: plan.status, version: order.version, stockChanges: [], legacy: true }
  }, true)
}
export async function saveAdminOrder(id: string, input: Record<string, unknown>, actor: string) {
  if (await isNewOrder(id)) return updateOrder(id, input, actor)
  return transaction(async client => {
    await commerceLock(client)
    const order = await read(client, id, true), plan = legacyPlan(order, input)
    const updated = (await client.query<CommerceOrder>('UPDATE public.orders SET recipient_name=$2,recipient_phone=$3,recipient_address=$4,payment_method=$5,payment_status=$6,payment_amount=$7,status=$8,version=version+1 WHERE id=$1 RETURNING *', [id, plan.name, plan.phone, plan.address, plan.method, plan.paymentStatus, plan.paidAmount || null, plan.status])).rows[0]
    // Legacy customer lookup can read the old orders row; keep private notes in RLS-protected audit data.
    if (order.commerce_version !== 2) updated.admin_memo = plan.memo
    await audit(client, id, updated.version, actor, publicOrder(order), publicOrder(updated))
    return { order: publicOrder(updated), legacy: true }
  })
}
export async function archiveAdminOrder(id: string, input: Record<string, unknown>, actor: string) {
  if (typeof input.archived !== 'boolean') throw new CommerceError('INVALID_ARCHIVE', '보관 여부를 확인해 주세요.')
  return transaction(async client => {
    await commerceLock(client)
    const order = await read(client, id, true)
    if (integer(input.version, '주문 버전', 1) !== order.version) throw new CommerceError('VERSION_CONFLICT', '주문이 변경되었습니다. 다시 불러와 주세요.', 409)
    if (input.archived && order.commerce_version === 2 && !((order.inventory_state === 'released' && order.payment_status === 'cancelled') || (order.status === '배송완료' && order.payment_status === 'paid'))) throw new CommerceError('ORDER_NOT_ARCHIVABLE', '취소·정산 또는 배송이 완료된 주문만 보관할 수 있습니다.', 409)
    const updated = (await client.query<CommerceOrder>('UPDATE public.orders SET deleted_at=$2,version=version+1 WHERE id=$1 RETURNING *', [id, input.archived ? new Date().toISOString() : null])).rows[0]
    if (order.commerce_version !== 2) updated.admin_memo = order.admin_memo
    await audit(client, id, updated.version, actor, publicOrder(order), publicOrder(updated))
    return { order: publicOrder(updated) }
  })
}

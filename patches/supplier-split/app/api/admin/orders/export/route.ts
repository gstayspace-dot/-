import { NextRequest, NextResponse } from 'next/server'
import { receiptAdmin } from '@/lib/receipt-admin-auth'
import { supabase, fetchOrderItemsForOrders, type DbOrder } from '@/lib/supabaseClient'
import { loadShippingSuppliers } from '@/lib/shipping-server'
import { DEFAULT_SHIPPING_NAME } from '@/lib/shipping-quote'
import { ORDER_WORKBOOK_MIME } from '@/lib/order-workbook'
import { exportDateRange, supplierOrderExcel, supplierOrderGroup, type SupplierExportRow } from '@/lib/supplier-order-export'
export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f-]{36}$/i
const MAX_SELECTED_ORDERS = 1000

/** Rows for the purchase order: either every order in a date range, or the orders the admin ticked. */
async function exportRows(supplier: string, supplierIds: Set<string>, source: { range: { start: string; end: string } } | { orderIds: string[] }): Promise<SupplierExportRow[]> {
  const orders: DbOrder[] = []
  if ('orderIds' in source) {
    for (let offset = 0; offset < source.orderIds.length; offset += 100) {
      const { data, error } = await supabase.from('orders').select('*').in('id', source.orderIds.slice(offset, offset + 100))
      if (error) throw new Error('주문 조회 실패')
      orders.push(...data as DbOrder[])
    }
    orders.sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
  } else {
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await supabase.from('orders').select('*').gte('created_at', source.range.start).lt('created_at', source.range.end).is('deleted_at', null).order('created_at').order('id').range(offset, offset + 499)
      if (error) throw new Error('주문 조회 실패')
      orders.push(...data as DbOrder[])
      if (!data || data.length < 500) break
    }
  }
  const result = await fetchOrderItemsForOrders(orders.map(order => order.id))
  if (result.error) throw new Error('주문 상품 조회 실패')
  const items = result.data ?? [], suppliers = await loadShippingSuppliers()
  const legacyIds = Array.from(new Set(items.filter(item => !item.supplier_name).map(item => item.product_id)))
  const current = new Map<string, string | null>()
  for (let offset = 0; offset < legacyIds.length; offset += 80) {
    const { data, error } = await supabase.from('products').select('id,supplier_id').in('id', legacyIds.slice(offset, offset + 80))
    if (error) throw new Error('배송처 조회 실패')
    data?.forEach(product => current.set(product.id, product.supplier_id))
  }
  return items.flatMap(item => {
    const order = orders.find(order => order.id === item.order_id)
    if (!order) return []
    const historical = !!item.supplier_name
    const supplierId = historical ? item.supplier_id ?? null : current.get(item.product_id) ?? null
    if (supplier !== 'all' && (supplier === 'default' ? supplierId !== null : !supplierId || !supplierIds.has(supplierId))) return []
    const supplierName = historical ? item.supplier_name! : suppliers.find(s => s.id === supplierId)?.name ?? DEFAULT_SHIPPING_NAME
    const shippingFee = order.shipping_breakdown?.find(group => group.supplierId === supplierId)?.shippingFee ?? null
    return [{ order, item, supplierId, supplierName, shippingFee, historical }]
  })
}

export async function GET(request: NextRequest) {
  if (!(await receiptAdmin(request))) return NextResponse.json({ error: '관리자로 다시 로그인해주세요.' }, { status: 401 })
  const params = request.nextUrl.searchParams, from = params.get('from') ?? '', to = params.get('to') ?? '', supplier = params.get('supplier') ?? 'all'
  let range
  try { range = exportDateRange(from, to) } catch { return NextResponse.json({ error: '조회 날짜를 확인해주세요.' }, { status: 400 }) }
  // A purchase-order group sends the ids of all its warehouses (e.g. 수입원_G, 수입원_G-1).
  const supplierIds = new Set(['all', 'default'].includes(supplier) ? [] : supplier.split(','))
  if (!['all', 'default'].includes(supplier) && (supplierIds.size > 50 || Array.from(supplierIds).some(id => !UUID.test(id)))) return NextResponse.json({ error: '배송처를 확인해주세요.' }, { status: 400 })
  try {
    const rows = await exportRows(supplier, supplierIds, { range })
    const workbook = supplierOrderExcel(rows)
    return new NextResponse(workbook, { headers: { 'Content-Type': ORDER_WORKBOOK_MIME, 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': `attachment; filename="supplier-orders-${from}-${to}.xlsx"`, 'Cache-Control': 'no-store', 'X-Export-Rows': String(rows.length) } })
  } catch { return NextResponse.json({ error: '배송처별 발주서를 만들지 못했습니다. 다시 시도해주세요.' }, { status: 503 }) }
}

/** The ticked orders, one .xlsx per purchase-order destination (발주처). */
export async function POST(request: NextRequest) {
  if (!(await receiptAdmin(request))) return NextResponse.json({ error: '관리자로 다시 로그인해주세요.' }, { status: 401 })
  const body = await request.json().catch(() => null) as { orderIds?: unknown } | null
  const raw = body?.orderIds
  const orderIds = Array.isArray(raw) ? Array.from(new Set(raw.filter((id): id is string => typeof id === 'string'))) : []
  if (!orderIds.length || orderIds.length > MAX_SELECTED_ORDERS || orderIds.some(id => !UUID.test(id))) return NextResponse.json({ error: `주문을 1건 이상 ${MAX_SELECTED_ORDERS}건 이하로 선택해주세요.` }, { status: 400 })
  try {
    const rows = await exportRows('all', new Set(), { orderIds })
    const groups = new Map<string, SupplierExportRow[]>()
    for (const row of rows) {
      const name = (row.supplierId ? supplierOrderGroup(row.supplierName) : row.supplierName) || '기본배송'
      groups.set(name, [...(groups.get(name) ?? []), row])
    }
    const files = Array.from(groups, ([name, groupRows]) => ({ name, orders: new Set(groupRows.map(row => row.order.id)).size, items: groupRows.length, data: Buffer.from(supplierOrderExcel(groupRows)).toString('base64') }))
      .sort((a, b) => a.name.localeCompare(b.name, 'ko'))
    return NextResponse.json({ files }, { headers: { 'Cache-Control': 'no-store' } })
  } catch { return NextResponse.json({ error: '발주처별 발주서를 만들지 못했습니다. 다시 시도해주세요.' }, { status: 503 }) }
}

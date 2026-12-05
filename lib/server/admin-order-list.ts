import 'server-only'
import { CommerceError } from '../commerce/errors'
import { uuid } from '../commerce/validation'
import type { AdminOrderItem } from '../commerce/admin-orders'
import { transaction } from './db'
import { publicOrder, type CommerceOrder } from './orders'
export async function listAdminOrders(requestedIds?: unknown) {
  let ids: string[] | undefined
  if (requestedIds !== undefined) {
    if (!Array.isArray(requestedIds) || !requestedIds.length || requestedIds.length > 500) throw new CommerceError('INVALID_ORDERS', '주문은 1~500개까지 선택해 주세요.')
    ids = Array.from(new Set(requestedIds.map(uuid)))
  }
  return transaction(async client => {
    const found = (await client.query<CommerceOrder>(ids ? 'SELECT * FROM public.orders WHERE id=ANY($1::uuid[]) ORDER BY created_at DESC,id DESC' : 'SELECT * FROM public.orders ORDER BY created_at DESC,id DESC LIMIT 501', ids ? [ids] : [])).rows
    if (ids && found.length !== ids.length) throw new CommerceError('ORDERS_CHANGED', '선택한 주문 중 일부가 없습니다. 목록을 다시 불러와 주세요.', 409)
    const rows = ids ? found : found.slice(0, 500)
    const legacyIds = rows.filter(o => o.commerce_version !== 2).map(o => o.id)
    const privateNotes = legacyIds.length ? (await client.query("SELECT DISTINCT ON(order_id) order_id,after_data->>'admin_memo' AS memo FROM public.order_change_logs WHERE order_id=ANY($1::uuid[]) AND after_data ? 'admin_memo' ORDER BY order_id,order_version DESC", [legacyIds])).rows : []
    for (const order of rows) { const note = privateNotes.find(n => n.order_id === order.id); if (note) order.admin_memo = note.memo ?? '' }
    const items = (await client.query<AdminOrderItem>('SELECT * FROM public.order_items WHERE order_id=ANY($1::uuid[]) ORDER BY parent_item_id NULLS FIRST,id', [rows.map(o => o.id)])).rows
    return { orders: rows.map(order => ({ ...publicOrder(order), items: items.filter(i => i.order_id === order.id) })), commerceEnabled: true, hasMore: !ids && found.length > 500 }
  }, true)
}

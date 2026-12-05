import { NextResponse } from 'next/server'
import { supabase, type DbOrder, type DbOrderItem } from '@/lib/supabaseClient'
import { requireAdmin } from '@/lib/server/auth'
import { endpoint } from '@/lib/server/http'
import { listAdminOrders } from '@/lib/server/admin-order-list'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  if (process.env.COMMERCE_V2_ENABLED === 'true') return endpoint(async () => { await requireAdmin(request); return listAdminOrders() })
  const [{ data: orderRows, error: ordersError }, { data: itemRows, error: itemsError }] = await Promise.all([
    supabase.from('orders').select('*').order('created_at', { ascending: false }),
    supabase.from('order_items').select('*'),
  ])
  if (ordersError || itemsError) return NextResponse.json({ error: '주문 상품을 불러오지 못했습니다.' }, { status: 500 })
  const itemsByOrder = new Map<string, DbOrderItem[]>()
  for (const row of (itemRows ?? []) as DbOrderItem[]) itemsByOrder.set(row.order_id, [...(itemsByOrder.get(row.order_id) ?? []), row])
  const orders = ((orderRows ?? []) as DbOrder[]).map(order => ({ ...order, items: itemsByOrder.get(order.id) ?? [] }))
  return NextResponse.json({ orders, commerceEnabled: false }, { headers: { 'Cache-Control': 'no-store, max-age=0' } })
}

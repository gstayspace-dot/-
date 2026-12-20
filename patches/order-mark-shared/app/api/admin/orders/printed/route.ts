import { NextRequest, NextResponse } from 'next/server'
import { receiptAdmin } from '@/lib/receipt-admin-auth'
import { orderPrintsDb, missingTable, isOrderId, ORDER_PRINT_KEEP_DAYS } from '@/lib/order-sheet-prints'
export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'private, no-store' }

// GET: every 발주서 출력완료 mark of the last 120 days → { available, printed: { orderId: printedAt } }
export async function GET(request: NextRequest) {
  if (!(await receiptAdmin(request))) return NextResponse.json({ error: '관리자로 다시 로그인해주세요.' }, { status: 401, headers })
  const db = orderPrintsDb()
  if (!db) return NextResponse.json({ available: false, printed: {} }, { headers })
  const cutoff = new Date(Date.now() - ORDER_PRINT_KEEP_DAYS * 86400000).toISOString()
  const printed: Record<string, string> = {}
  for (let offset = 0; offset < 50000; offset += 1000) {
    const { data, error } = await db.from('order_sheet_prints').select('order_id,printed_at').gte('printed_at', cutoff).order('order_id').range(offset, offset + 999)
    if (missingTable(error)) return NextResponse.json({ available: false, printed: {} }, { headers })
    if (error) return NextResponse.json({ error: '출력 기록을 불러오지 못했습니다.' }, { status: 503, headers })
    for (const row of data ?? []) printed[row.order_id as string] = row.printed_at as string
    if (!data || data.length < 1000) break
  }
  return NextResponse.json({ available: true, printed }, { headers })
}

// POST { orderIds, printedAt? }: mark these orders' 발주서 as printed.
export async function POST(request: NextRequest) {
  if (!(await receiptAdmin(request))) return NextResponse.json({ error: '관리자로 다시 로그인해주세요.' }, { status: 401, headers })
  const body = await request.json().catch(() => null) as { orderIds?: unknown; printedAt?: unknown } | null
  const ids = Array.isArray(body?.orderIds) ? Array.from(new Set(body!.orderIds)) : []
  if (!ids.length || ids.length > 2000 || !ids.every(isOrderId)) return NextResponse.json({ error: '주문을 확인해주세요.' }, { status: 400, headers })
  const at = typeof body?.printedAt === 'string' && Number.isFinite(Date.parse(body.printedAt)) && Date.parse(body.printedAt) <= Date.now() + 60000 ? new Date(body.printedAt).toISOString() : new Date().toISOString()
  const db = orderPrintsDb()
  if (!db) return NextResponse.json({ available: false }, { headers })
  for (let offset = 0; offset < ids.length; offset += 500) {
    const { error } = await db.from('order_sheet_prints').upsert(ids.slice(offset, offset + 500).map(order_id => ({ order_id, printed_at: at })), { onConflict: 'order_id' })
    if (missingTable(error)) return NextResponse.json({ available: false }, { headers })
    if (error) return NextResponse.json({ error: '출력 기록을 저장하지 못했습니다.' }, { status: 503, headers })
  }
  return NextResponse.json({ available: true, printedAt: at }, { headers })
}

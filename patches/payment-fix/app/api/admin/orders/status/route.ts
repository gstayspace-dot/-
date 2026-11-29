import { payappFinancialLocked } from '@/lib/payapp-order'
import { recordMarketingPayment } from '@/lib/marketing/server'
import { receiptAdmin } from '@/lib/receipt-admin-auth'
import { NextResponse, type NextRequest } from 'next/server'
import { supabase } from '@/lib/supabaseClient'
import { issueReceipt, cancelReceipt } from '@/lib/cash-receipt'
const STATUSES = new Set(['입금대기','결제대기','결제완료','배송중','배송완료','결제취소','환불확인필요','결제요청실패'])
export async function POST(request: NextRequest) {
  if (!(await receiptAdmin(request))) return NextResponse.json({ error: '관리자로 다시 로그인한 후 진행해주세요.' }, { status: 401 })
  let body
  try { body = await request.json() } catch { return NextResponse.json({ error: '잘못된 요청입니다.' }, { status: 400 }) }
  if (!body || typeof body.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.id) || !STATUSES.has(body.status)) return NextResponse.json({ error: '주문과 상태를 확인해주세요.' }, { status: 400 })
  const { data: order, error } = await supabase.from('orders').select('*').eq('id',body.id).maybeSingle()
  if (error || !order) return NextResponse.json({ error: '주문을 조회하지 못했습니다.' }, { status: 404 })
  const note = order.customer_request ?? ''
  if (note.includes('\n[[ORDER_EDIT_LOCK:')) return NextResponse.json({ error: '주문 수정이 진행 중입니다. 잠시 후 다시 시도해주세요.' }, { status: 409 })
  const isGateway = payappFinancialLocked(order) || note.startsWith('[토스결제]')
  const isBank = !isGateway && !note.startsWith('[카드결제]') && (order.payment_method === 'BANK' || note.startsWith('[계좌이체]') || !order.payment_method)
  if (isGateway && body.status === '결제완료' && !order.payment_confirmed_at) return NextResponse.json({ error: '페이앱·토스 결제는 결제사 완료 통보 후 반영됩니다.' }, { status: 409 })
  const paid = isBank && body.status === '결제완료' && !order.payment_confirmed_at
  const { data: saved, error: saveError } = await supabase.from('orders').update({ status: body.status, ...(paid ? { payment_method: 'BANK', payment_amount: order.total_price, payment_confirmed_at: new Date().toISOString() } : {}) }).eq('id',body.id).eq('status',order.status).select('id')
  if (saveError || !saved?.length) return NextResponse.json({ error: '상태 저장에 실패했습니다. 다시 조회해주세요.' }, { status: 409 })
  if (paid || (isBank && body.status === '결제완료' && order.payment_confirmed_at)) await recordMarketingPayment(body.id, 'bank', order.total_price)
  if (isBank && ['결제취소','환불확인필요'].includes(body.status)) await recordMarketingPayment(body.id, 'bank', order.total_price, body.status === '결제취소' ? 'cancelled' : 'review')
  let receipt = null, warning = ''
  try {
    if (body.status === '결제완료') receipt = await issueReceipt(body.id)
    if (isBank && body.status === '결제취소') await cancelReceipt(body.id)
  } catch { warning = '주문 상태는 저장됐지만 현금영수증 처리 결과를 확인해야 합니다.' }
  return NextResponse.json({ ok: true, receipt, warning })
}

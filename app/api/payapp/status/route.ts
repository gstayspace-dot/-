import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabaseClient'
import { payappConfig, payappToken, secureEqual } from '@/lib/payapp'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export async function GET(request: Request) {
  const { linkval } = payappConfig()
  if (!linkval) return NextResponse.json({ error: '결제 설정을 확인해주세요.' }, { status: 503 })
  const params = new URL(request.url).searchParams
  const id = params.get('id') ?? ''
  const token = params.get('token') ?? ''
  const invalid = () => NextResponse.json({ error: '결제 확인 정보를 확인해주세요.' }, { status: 403 })
  if (!/^[0-9a-f-]{36}$/i.test(id) || !/^[0-9a-f]{64}$/.test(token)) return invalid()
  const { data: order, error } = await supabase.from('orders').select('total_price,status,payment_method,payment_amount,payment_confirmed_at').eq('id', id).maybeSingle()
  if (error) return NextResponse.json({ error: '주문 조회에 실패했습니다.' }, { status: 500 })
  if (!order || !secureEqual(token, payappToken('return', id, order.payment_amount ?? order.total_price))) return invalid()
  const cancelled = ['결제취소', '환불확인필요', '결제요청실패'].includes(order.status)
  return NextResponse.json({ status: order.status, paid: !cancelled && order.payment_method?.startsWith('PAYAPP') && Boolean(order.payment_confirmed_at), total: order.total_price, paidAmount: order.payment_confirmed_at ? order.payment_amount ?? order.total_price : 0 }, { headers: { 'Cache-Control': 'no-store' } })
}

import { NextResponse } from 'next/server'
import { quoteShippingCart, shippingRecommendations, ShippingError } from '@/lib/shipping-server'
export const dynamic = 'force-dynamic'
export async function POST(request: Request) {
  let body
  try { body = await request.json() } catch { return NextResponse.json({ error: '장바구니 정보를 확인해주세요.' }, { status: 400 }) }
  try {
    const quote = await quoteShippingCart(body?.items)
    const recommendations = await shippingRecommendations(quote.groups).catch(() => ({}))
    return NextResponse.json({ ...quote, recommendations }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : '배송비 확인 실패' }, { status: error instanceof ShippingError ? error.status : 503 })
  }
}

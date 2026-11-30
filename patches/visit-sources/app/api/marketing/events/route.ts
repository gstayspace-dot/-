import { collectVisitSource, clearTrafficEntry } from '@/lib/marketing/traffic-server'
import { NextRequest, NextResponse } from 'next/server'
import { consent, ensureSession, marketingEnabled, marketingExternalEnabled, readBody, sameOrigin, setConsent, setContext } from '@/lib/marketing/server'
import { funnelInput } from '@/lib/marketing/shared'
export const runtime = 'nodejs'
export async function POST(request: NextRequest) {
  if (!marketingEnabled()) return NextResponse.json({ enabled: false }, { status: 503 })
  if (!sameOrigin(request)) return NextResponse.json({ error: '허용되지 않은 요청입니다.' }, { status: 403 })
  try {
    const body = await readBody(request)
    const isConsent = body?.type === 'consent' && typeof body.allowed === 'boolean'
    const event = funnelInput(body)
    if (!isConsent && !event) return NextResponse.json({ error: '이벤트 형식을 확인해주세요.' }, { status: 400 })
    const { db, value } = await ensureSession(request)
    if (isConsent) {
      if (body.allowed && !marketingExternalEnabled()) return NextResponse.json({ error: '외부 분석 연동은 아직 활성화되지 않았습니다.' }, { status: 409 })
      if (!body.allowed) { const { error } = await db.rpc('marketing_withdraw', { p_visitor: value.visitor }); if (error) throw new Error('withdraw') }
      const response = NextResponse.json({ enabled: true, allowed: body.allowed })
      setConsent(response, body.allowed); setContext(response, value)
      return response
    }
    if (!event) return NextResponse.json({ error: '이벤트 형식을 확인해주세요.' }, { status: 400 })
    const allowed = consent(request)
    const requested = event.type === 'add_to_cart' && event.productId ? [{ productId: event.productId, quantity: 1 }] : event.items
    const items: { item_id: string; quantity: number; price: number }[] = []
    if (allowed && requested.length) {
      const { data: products, error } = await db.from('products').select('id,live_price').in('id', requested.map(i => i.productId))
      if (error) throw new Error('products')
      for (const item of requested) {
        const product = products?.find(p => p.id === item.productId)
        if (product && Number.isSafeInteger(product.live_price) && product.live_price >= 0) items.push({ item_id: product.id, quantity: item.quantity, price: product.live_price })
      }
    }
    const { data, error } = await db.rpc('marketing_collect', { p_id: event.id, p_session: value.session, p_kind: event.type, p_product: event.productId, p_external: allowed, p_items: items })
    if (error) return NextResponse.json({ error: '이벤트를 저장하지 못했습니다.' }, { status: 503 })
    if (event.type === 'visit') await collectVisitSource(db, request, value, body)
    const response = NextResponse.json({ enabled: true, eventId: data, pixel: allowed && Boolean(process.env.TIKTOK_PIXEL_ID), consent: allowed, externalEnabled: marketingExternalEnabled(), consentKnown: Boolean(request.cookies.get('living_marketing_consent')) }, { headers: { 'Cache-Control': 'no-store' } })
    setContext(response, value)
    if (event.type === 'visit') clearTrafficEntry(response)
    return response
  } catch { return NextResponse.json({ error: '추적 요청을 처리하지 못했습니다.' }, { status: 400 }) }
}

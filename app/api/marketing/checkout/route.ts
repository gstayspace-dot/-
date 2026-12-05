import { NextRequest, NextResponse } from 'next/server'
import { consent, ensureSession, marketingEnabled, sameOrigin, setContext } from '@/lib/marketing/server'
export async function POST(request: NextRequest) {
  if (!marketingEnabled()) return NextResponse.json({ enabled: false }, { status: 503 })
  if (!sameOrigin(request)) return NextResponse.json({ error: '허용되지 않은 요청입니다.' }, { status: 403 })
  try {
    const { db, value } = await ensureSession(request)
    const { data, error } = await db.rpc('marketing_reserve', { p_session: value.session, p_external: consent(request) })
    if (error || !data) throw new Error('reservation')
    const response = NextResponse.json({ orderId: data }, { headers: { 'Cache-Control': 'no-store' } })
    setContext(response, value); return response
  } catch { return NextResponse.json({ error: '추적 연결을 준비하지 못했습니다.' }, { status: 503 }) }
}

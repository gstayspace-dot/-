import { NextResponse } from 'next/server'

export async function GET() {
  return NextResponse.json({ ok: true, route: '/api/toss/webhook' })
}

export async function POST(request: Request) {
  const raw = await request.text()

  try {
    // TODO: verify Toss Payments headers and payload signature before trusting the event.
    const body = raw ? JSON.parse(raw) : null
    console.info('toss webhook received', {
      eventType: body?.eventType ?? body?.type ?? 'unknown',
      orderId: body?.data?.orderId ?? body?.orderId ?? null,
    })
  } catch (error) {
    console.warn('toss webhook payload parse failed', error)
  }

  return NextResponse.json({ received: true })
}

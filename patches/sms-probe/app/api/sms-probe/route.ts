// Temporary diagnostic route, deployed only to a no-traffic candidate and never promoted.
// Checks whether this server can reach KShot again. Sends use KShot test mode (testmode_yn=Y):
// nothing is delivered or charged. Returns only result codes and messages: no phone numbers, keys or text.
import { createHash } from 'crypto'
import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'
const TOKEN_SHA256 = '40653aa7b191452767d69f82b9ff6bef8cd38a8c17202cb858b147dae5169b9f'
const mask = (value: unknown) => String(value ?? '').replace(/\d[\d-]{6,}\d/g, m => '#'.repeat(m.length)).slice(0, 200)

async function call(label: string, run: () => Promise<Response>) {
  const started = Date.now()
  try {
    const res = await run()
    const text = await res.text()
    let body: Record<string, unknown> | null = null
    try { body = JSON.parse(text) } catch { /* not JSON */ }
    return { label, ms: Date.now() - started, http: res.status, result_code: body?.result_code, message: mask(body ? body.message : text) }
  } catch (error) {
    const e = error as { name?: string; message?: string; cause?: { code?: string } }
    return { label, ms: Date.now() - started, error: mask([e?.name, e?.message, e?.cause?.code].filter(Boolean).join(' | ')) }
  }
}

async function ask(url: string) {
  try { return (await (await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) })).text()).trim().slice(0, 60) } catch { return 'failed' }
}

export async function GET(request: Request) {
  const token = request.headers.get('x-probe-token') ?? ''
  if (createHash('sha256').update(token).digest('hex') !== TOKEN_SHA256) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const key = process.env.KSHOT_API_KEY?.trim() ?? ''
  const userId = process.env.KSHOT_USER_ID ?? ''
  const sender = (process.env.KSHOT_SENDER ?? '').replace(/\D/g, '')
  const fields = { key, user_id: userId, sender, receiver: sender, msg: '연결 점검', testmode_yn: 'Y' }
  const signal = () => AbortSignal.timeout(10000)
  const query = new URL('https://munjaro.net/apis/send')
  for (const [k, v] of Object.entries(fields)) query.searchParams.set(k, v)
  const form = new FormData()
  for (const [k, v] of Object.entries(fields)) form.set(k, v)
  const charge = new URL('https://munjaro.net/apis/chkCharge')
  charge.searchParams.set('key', key); charge.searchParams.set('user_id', userId)
  const out = {
    at: new Date().toISOString(),
    configured: { key: Boolean(key), userId: Boolean(userId), sender: Boolean(sender) },
    egress: await ask('https://api.ipify.org'),
    results: [
      await call('test send, query string (vendor format)', () => fetch(query, { method: 'POST', cache: 'no-store', redirect: 'error', signal: signal() })),
      await call('test send, form body (current live code)', () => fetch('https://munjaro.net/apis/send/', { method: 'POST', body: form, cache: 'no-store', redirect: 'error', signal: signal() })),
      await call('balance check', () => fetch(charge, { method: 'POST', cache: 'no-store', redirect: 'error', signal: signal() })),
    ],
  }
  return NextResponse.json(out)
}

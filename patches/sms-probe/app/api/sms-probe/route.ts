// Temporary diagnostic route, deployed only to a no-traffic candidate and never promoted.
// It sends nothing that is delivered or charged (KShot test mode) and returns only result codes,
// dates and delivery states: no phone numbers, keys or message text.
import { createHash } from 'crypto'
import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'
const TOKEN_SHA256 = '40653aa7b191452767d69f82b9ff6bef8cd38a8c17202cb858b147dae5169b9f'
const mask = (value: unknown) => String(value ?? '').replace(/\d[\d-]{6,}\d/g, m => '#'.repeat(m.length)).slice(0, 300)
const hidden = /receiver|phone|msg|title|sender|rcv|recv|text|key/i

async function post(path: string, fields: Record<string, string>) {
  const form = new FormData()
  for (const [k, v] of Object.entries(fields)) form.set(k, v)
  try {
    const res = await fetch('https://munjaro.net' + path, { method: 'POST', body: form, cache: 'no-store' })
    const text = await res.text()
    let body: unknown = null
    try { body = JSON.parse(text) } catch { return { http: res.status, raw: mask(text) } }
    const b = body as Record<string, unknown>
    const list = Array.isArray(b.list) ? (b.list as Record<string, unknown>[]).slice(0, 40).map(row => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, hidden.test(k) ? '…' : mask(v)]))) : undefined
    return { http: res.status, result_code: b.result_code, message: mask(b.message), keys: Object.keys(b), ...Object.fromEntries(Object.entries(b).filter(([k]) => !hidden.test(k) && k !== 'list' && k !== 'message').map(([k, v]) => [k, mask(typeof v === 'object' ? JSON.stringify(v) : v)])), list }
  } catch (error) {
    return { error: mask(error instanceof Error ? error.message : error) }
  }
}

export async function GET(request: Request) {
  const token = request.headers.get('x-probe-token') ?? ''
  if (createHash('sha256').update(token).digest('hex') !== TOKEN_SHA256) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const key = process.env.KSHOT_API_KEY?.trim() ?? ''
  const uid = process.env.KSHOT_USER_ID ?? ''
  const sender = (process.env.KSHOT_SENDER ?? '').replace(/\D/g, '')
  const auth = { key, user_id: uid }
  const out: Record<string, unknown> = { keyPresent: Boolean(key), keyLength: key.length, userIdPresent: Boolean(uid), senderPresent: Boolean(sender) }
  out.testSend = await post('/apis/send/', { ...auth, sender, receiver: sender, msg: 'test', testmode_yn: 'Y' })
  out.list = await post('/apis/sms_list/', { ...auth, page: '1', page_size: '40' })
  const mid = request.headers.get('x-mid')
  if (mid && /^\d+$/.test(mid)) out.listMid = await post('/apis/sms_list/', { ...auth, mid, page: '1', page_size: '30' })
  for (const path of ['/apis/remain/', '/apis/point/', '/apis/balance/', '/apis/sms_remain/']) out[path] = await post(path, auth)
  return NextResponse.json(out)
}

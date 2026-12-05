import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import type { NextRequest, NextResponse } from 'next/server'
import { SESSION_SECONDS, ATTRIBUTION_SECONDS, UUID, type PaymentSource } from './shared'

export function marketingEnabled() {
  return process.env.MARKETING_ENABLED === 'true' && (process.env.MARKETING_SIGNING_SECRET?.length ?? 0) >= 32
}
export function marketingExternalEnabled() { return process.env.MARKETING_EXTERNAL_ENABLED === 'true' }
export function marketingDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!marketingEnabled() || !url || !key) return null
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(1500) }) } })
}
export function opaque(value: string) {
  return createHmac('sha256', process.env.MARKETING_SIGNING_SECRET || '').update(value).digest('hex')
}
type Context = { visitor: string; session: string; video: string | null; expires: number; attributionExpires?: number }
function sign(value: object) {
  const payload = Buffer.from(JSON.stringify(value)).toString('base64url')
  return `${payload}.${opaque(payload)}`
}
function unpack<T>(raw: string | undefined): T | null {
  if (!raw || raw.length > 1024) return null
  const [payload, sig] = raw.split('.')
  const expected = opaque(payload)
  if (!sig || Buffer.byteLength(sig) !== Buffer.byteLength(expected) || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null
  try { return JSON.parse(Buffer.from(payload, 'base64url').toString()) as T } catch { return null }
}
export function consent(request: NextRequest) {
  if (!marketingExternalEnabled()) return false
  const value = unpack<{ allowed: boolean; expires: number }>(request.cookies.get('living_marketing_consent')?.value)
  return Boolean(value?.allowed && value.expires > Date.now())
}
export function context(request: NextRequest, video?: string | null): Context {
  const old = unpack<Context>(request.cookies.get('living_marketing_session')?.value)
  const now = Date.now()
  if (video === undefined && old && old.expires > now && (!old.video || !old.attributionExpires || old.attributionExpires > now)) return old
  const visitor = unpack<{ id: string; expires: number }>(request.cookies.get('living_marketing_visitor')?.value)
  const visitorId = visitor && visitor.expires > now && UUID.test(visitor.id) ? visitor.id : randomUUID()
  const saved = unpack<{ visitor: string; video: string; expires: number }>(request.cookies.get('living_marketing_attribution')?.value)
  const retained = video === undefined && saved && saved.visitor === visitorId && UUID.test(saved.video) && saved.expires > now && saved.expires <= now + ATTRIBUTION_SECONDS * 1000 ? saved : null
  const attributedVideo = video === undefined ? retained?.video ?? null : video
  return { visitor: visitorId, session: randomUUID(), video: attributedVideo, expires: now + SESSION_SECONDS * 1000,
    ...(attributedVideo ? { attributionExpires: retained?.expires ?? now + ATTRIBUTION_SECONDS * 1000 } : {}) }
}
const opts = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/' }
export function setContext(response: NextResponse, value: Context) {
  response.cookies.set('living_marketing_session', sign(value), { ...opts, maxAge: Math.max(1, Math.ceil((value.expires - Date.now()) / 1000)) })
  response.cookies.set('living_marketing_visitor', sign({ id: value.visitor, expires: Date.now() + 30 * 86400 * 1000 }), { ...opts, maxAge: 30 * 86400 })
  if (value.video && value.attributionExpires && value.attributionExpires > Date.now()) {
    response.cookies.set('living_marketing_attribution', sign({ visitor: value.visitor, video: value.video, expires: value.attributionExpires }), { ...opts, maxAge: Math.max(1, Math.ceil((value.attributionExpires - Date.now()) / 1000)) })
  } else {
    response.cookies.set('living_marketing_attribution', '', { ...opts, maxAge: 0 })
  }
}
export function setConsent(response: NextResponse, allowed: boolean) {
  response.cookies.set('living_marketing_consent', sign({ allowed, expires: Date.now() + 180 * 86400 * 1000 }), { ...opts, maxAge: 180 * 86400 })
}
export function sameOrigin(request: NextRequest) {
  const raw = request.headers.get('origin')
  if (!raw || request.headers.get('sec-fetch-site') === 'cross-site') return false
  try {
    const origin = new URL(raw)
    if (origin.origin !== raw) return false
    const configured = process.env.MARKETING_PUBLIC_ORIGIN
    if (configured) return raw === new URL(configured).origin
    const loopback = ['localhost','127.0.0.1','[::1]'].includes(origin.hostname)
    if (origin.protocol !== 'https:' && !(origin.protocol === 'http:' && loopback)) return false
    // Next.js can normalize request.url to localhost behind a reverse proxy.
    return raw === new URL(request.url).origin || origin.host === request.headers.get('host')
  } catch { return false }
}
export async function readBody(request: NextRequest) {
  if (Number(request.headers.get('content-length') || 0) > 4096) throw new Error('size')
  if (!request.body) throw new Error('body')
  const reader = request.body.getReader(), parts: Uint8Array[] = []
  let length = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.byteLength
    if (length > 4096) { await reader.cancel(); throw new Error('size') }
    parts.push(value)
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'))
}
export async function ensureSession(request: NextRequest) {
  const db = marketingDb()
  if (!db) throw new Error('disabled')
  const value = context(request)
  const { error } = await db.from('marketing_sessions').upsert({ id: value.session, visitor_id: value.visitor, video_id: value.video, expires_at: new Date(value.expires).toISOString() }, { onConflict: 'id', ignoreDuplicates: true })
  if (error) throw new Error('session')
  return { db, value }
}

// Called exclusively after the existing route has verified and saved payment.
// Never read a client-supplied "paid" flag or trust the generic order status alone.
export async function recordMarketingPayment(orderId: string, source: PaymentSource, amount: number, state: 'paid' | 'cancelled' | 'review' = 'paid') {
  if (!marketingEnabled()) return
  try {
    const db = marketingDb()
    if (!db) throw new Error('configuration')
    const { error } = await db.rpc('marketing_record_payment', { p_order: orderId, p_source: source, p_amount: amount, p_state: state, p_event: opaque(`purchase:${orderId}`) })
    if (error) throw new Error('storage')
  } catch {
    // Do not leak order/customer/payment data or alter the payment response.
    console.error('marketing_payment_record_failed', { reference: opaque(`purchase:${orderId}`) })
  }
}

'use client'
import { trafficClientInput } from './traffic'
import { SESSION_SECONDS, UUID, type FunnelEvent } from './shared'

export const marketingPreferences = { allowed: false, known: false, pixel: false, externalEnabled: false }
let startedAt = 0
let ready: Promise<boolean> | null = null
let checkoutSent = false
function eventId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
  return hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20)
}
export async function sendMarketingRequest(route: 'events' | 'checkout', body: object, keepalive = false, timeoutMs = 1500) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try { return await fetch('/api/marketing/' + route, { method: 'POST', keepalive, headers: { 'Content-Type': 'application/json' }, signal: controller.signal, body: JSON.stringify(body) }) }
  finally { clearTimeout(timer) }
}
export function marketingStart(): Promise<boolean> {
  if (!ready || Date.now() - startedAt > SESSION_SECONDS * 1000) {
    startedAt = Date.now()
    ready = Promise.resolve().then(() => sendMarketingRequest('events', { type: 'visit', id: eventId(), ...trafficClientInput() }, false, 6000)).then(async r => {
      const data = await r.json()
      marketingPreferences.allowed = data.consent === true
      marketingPreferences.known = data.consentKnown === true
      marketingPreferences.pixel = data.pixel === true
      marketingPreferences.externalEnabled = data.externalEnabled === true
      if (!r.ok) ready = null
      return r.ok
    }).catch(() => { ready = null; return false })
  }
  return ready
}
export function marketingEvent(type: FunnelEvent, productId?: string, items?: { productId: string; quantity: number }[]) {
  if (Date.now() - startedAt > SESSION_SECONDS * 1000) checkoutSent = false
  if (type === 'begin_checkout' && checkoutSent) return
  if (type === 'begin_checkout') checkoutSent = true
  void marketingStart().then(async enabled => {
    if (!enabled) return
    const id = eventId()
    const response = await sendMarketingRequest('events', { type, id,
      ...(items ? { items: items.slice(0,40).map(i => ({ productId: i.productId, quantity: i.quantity })) } : {}),
      ...(productId && UUID.test(productId) ? { productId } : {}) }, true)
    const result = await response.json()
    if (response.ok && result.pixel && result.eventId) {
      const frame = document.getElementById('living-marketing-pixel') as HTMLIFrameElement | null
      frame?.contentWindow?.postMessage({ type: 'living-marketing', event: type, eventId: result.eventId, productId: productId && UUID.test(productId) ? productId : undefined }, '*')
    }
  }).catch(() => {})
}
export async function reserveMarketingOrder(): Promise<string | undefined> {
  let startupTimer: ReturnType<typeof setTimeout> | undefined
  try {
    const started = await Promise.race([marketingStart(), new Promise<boolean>(resolve => { startupTimer = setTimeout(() => resolve(false), 1500) })])
    if (!started) return undefined
    const res = await sendMarketingRequest('checkout', {})
    const data = await res.json()
    return res.ok && typeof data.orderId === 'string' && UUID.test(data.orderId) ? data.orderId : undefined
  } catch { return undefined } finally { if (startupTimer) clearTimeout(startupTimer) }
}

import { randomUUID } from 'node:crypto'
import { marketingDb, marketingExternalEnabled, opaque } from './server'
import { UUID, pixelNames } from './shared'

type Payload = { kind: keyof typeof pixelNames; client_id: string; session_id: string; video_code: string; product_id?: string; value?: number; currency?: string; timestamp: number; items?: { item_id: string; quantity: number; price: number }[] }
export function externalRequest(destination: string, eventId: string, p: Payload): { url: string; headers: Record<string, string>; body: unknown } | null {
  if (!marketingExternalEnabled()) return null
  if (!(p.kind in pixelNames) || !Number.isFinite(p.timestamp)) throw new Error('invalid event')
  const items = (p.items || []).filter(i => UUID.test(i.item_id) && Number.isSafeInteger(i.quantity) && i.quantity > 0 && Number.isSafeInteger(i.price) && i.price >= 0).map(i => ({ item_id: i.item_id, quantity: i.quantity, price: i.price }))
  if (p.kind === 'purchase' && !items.length) items.push({ item_id: 'unitemized_order', quantity: 1, price: Number(p.value) })
  const subtotal = items.reduce((total,i) => total + i.price * i.quantity, 0)
  if (p.kind === 'purchase' && (!Number.isSafeInteger(p.value) || Number(p.value) <= 0 || subtotal > Number(p.value))) throw new Error('invalid purchase amount')
  if (destination === 'ga4') {
    const measurement = process.env.GA4_MEASUREMENT_ID, secret = process.env.GA4_API_SECRET
    if (!measurement || !secret) return null
    const params = { session_id: parseInt(p.session_id.replace(/-/g, '').slice(0, 12), 16), engagement_time_msec: 1, video_code: p.video_code,
      ...(items.length ? { items } : p.product_id ? { items: [{ item_id: p.product_id }] } : {}),
      ...(p.kind === 'purchase' ? { transaction_id: eventId, value: subtotal, shipping: Number(p.value) - subtotal, paid_total: Number(p.value), currency: 'KRW' } : {}) }
    return { url: 'https://www.google-analytics.com/mp/collect?measurement_id=' + encodeURIComponent(measurement) + '&api_secret=' + encodeURIComponent(secret), headers: { 'Content-Type': 'application/json' },
      body: { client_id: p.client_id, timestamp_micros: p.timestamp * 1000000, non_personalized_ads: true, events: [{ name: p.kind === 'visit' ? 'page_view' : p.kind, params }] } }
  }
  const pixel = process.env.TIKTOK_PIXEL_ID, token = process.env.TIKTOK_ACCESS_TOKEN
  if (!pixel || !token) return null
  return { url: 'https://business-api.tiktok.com/open_api/v1.3/event/track/', headers: { 'Content-Type': 'application/json', 'Access-Token': token },
    body: { event_source: 'web', event_source_id: pixel, data: [{ event: pixelNames[p.kind], event_time: p.timestamp, event_id: eventId,
      user: { external_id: opaque('visitor:' + p.client_id) }, page: { url: (process.env.MARKETING_PUBLIC_ORIGIN || 'https://xn--oi2bm5bw2c73c.com') + '/marketing/pixel' },
      properties: { video_code: p.video_code, ...(items.length ? { contents: items.map(i => ({ content_id: i.item_id, quantity: i.quantity, price: i.price })), content_type: 'product' } : p.product_id ? { contents: [{ content_id: p.product_id, quantity: 1 }], content_type: 'product' } : {}), ...(p.kind === 'purchase' ? { value: Number(p.value), currency: 'KRW' } : {}) } }] } }
}
export async function dispatchMarketing() {
  if (!marketingExternalEnabled()) return { sent: 0, failed: 0, deferred: 0 }
  const db = marketingDb()
  if (!db) return { sent: 0, failed: 0, deferred: 0 }
  const token = randomUUID()
  const { data: rows, error } = await db.rpc('marketing_claim_outbox', { p_token: token })
  if (error) throw new Error('outbox unavailable')
  const result = { sent: 0, failed: 0, deferred: 0 }
  await Promise.all((rows ?? []).map(async (row: { event_id: string; destination: string; payload: Payload; attempts: number }) => {
    let state = 'failed'
    try {
      const spec = externalRequest(row.destination, row.event_id, row.payload)
      if (!spec) { state = 'pending'; result.deferred++ }
      else {
        const response = await fetch(spec.url, { method: 'POST', headers: spec.headers, body: JSON.stringify(spec.body), signal: AbortSignal.timeout(8000) })
        if (!response.ok) throw new Error('provider')
        if (row.destination === 'tiktok' && (await response.json()).code !== 0) throw new Error('provider')
        state = 'sent'; result.sent++
      }
    } catch { result.failed++ }
    const { error: saveError } = await db.from('marketing_outbox').update({ state, ...(state === 'pending' ? { attempts: Math.max(0, row.attempts - 1) } : {}), lock_token: null, locked_until: null,
      next_attempt_at: new Date(Date.now() + Math.min(3600000, 1000 * 2 ** row.attempts)).toISOString(), ...(state === 'sent' ? { sent_at: new Date().toISOString() } : {})
    }).eq('event_id', row.event_id).eq('destination', row.destination).eq('lock_token', token)
    if (saveError) throw new Error('outbox save failed')
  }))
  return result
}

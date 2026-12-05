export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
export const CODE = /^[a-zA-Z0-9_-]{8,64}$/
export const SESSION_SECONDS = 30 * 60
export const ATTRIBUTION_SECONDS = 30 * 86400
export type FunnelEvent = 'visit' | 'add_to_cart' | 'begin_checkout'
export type PaymentSource = 'toss' | 'payapp' | 'bank'
export const pixelNames = { visit: 'ViewContent', add_to_cart: 'AddToCart', begin_checkout: 'InitiateCheckout', purchase: 'Purchase' } as const

// No free text, customer data, payment keys, referrers or URL queries cross this boundary.
export function funnelInput(body: unknown): { type: FunnelEvent; id: string; productId: string | null; items: { productId: string; quantity: number }[] } | null {
  if (!body || typeof body !== 'object') return null
  const b = body as Record<string, unknown>
  if (!['visit', 'add_to_cart', 'begin_checkout'].includes(String(b.type)) || typeof b.id !== 'string' || !UUID.test(b.id)) return null
  if (b.productId != null && (typeof b.productId !== 'string' || !UUID.test(b.productId))) return null
  const items: { productId: string; quantity: number }[] = []
  if (b.items != null) {
    if (!Array.isArray(b.items) || b.items.length > 40) return null
    for (const row of b.items) {
      if (!row || typeof row.productId !== 'string' || !UUID.test(row.productId) || !Number.isSafeInteger(row.quantity) || row.quantity < 1 || row.quantity > 999) return null
      items.push({ productId: row.productId, quantity: row.quantity })
    }
  }
  return { items, type: b.type as FunnelEvent, id: b.id, productId: typeof b.productId === 'string' ? b.productId : null }
}

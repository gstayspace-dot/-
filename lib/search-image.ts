// Product representative images for search engines, served from this domain.
// Search collectors (Naver) skip images that redirect to other hosts or plain http,
// so the bytes are fetched here and returned directly with 200.
export type SearchImage = { type: string; bytes: Uint8Array<ArrayBuffer> }
export const SEARCH_IMAGE_MAX_BYTES = 8 * 1024 * 1024
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

export function searchImagePath(id: string) { return `/og/product/${encodeURIComponent(id)}.jpg` }

/** `<uuid>.jpg` → uuid; anything else → null. */
export function searchImageId(file: string) {
  const match = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jpg$/i.exec(file)
  return match ? match[1].toLowerCase() : null
}

/** Only public web addresses: no local, private, link-local or metadata hosts. */
export function publicImageUrl(value: string, base?: string): URL | null {
  let url: URL
  try { url = new URL(value, base) } catch { return null }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  if (url.username || url.password) return null
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (!host.includes('.') || host.endsWith('.local') || host.endsWith('.internal') || host === 'localhost') return null
  if (/^[0-9.]+$/.test(host) || host.includes(':')) return null
  return url
}

/** Naver shopping CDN serves WebP for *_webp types; ask for its JPEG rendition instead. */
export function preferJpegSource(url: URL): URL {
  if (url.hostname === 'shop-phinf.pstatic.net' && /webp/i.test(url.searchParams.get('type') || '')) {
    const next = new URL(url.href); next.searchParams.set('type', 'o1000'); return next
  }
  return url
}

export function decodeDataImage(value: string): SearchImage | null {
  const match = /^data:([^;,]+);base64,([\s\S]+)$/.exec(value)
  if (!match || !ALLOWED_TYPES.includes(match[1].toLowerCase())) return null
  const bytes = Uint8Array.from(Buffer.from(match[2], 'base64'))
  return bytes.length && bytes.length <= SEARCH_IMAGE_MAX_BYTES ? { type: match[1].toLowerCase(), bytes } : null
}

export function imageType(header: string | null) {
  const type = (header || '').split(';')[0].trim().toLowerCase()
  return ALLOWED_TYPES.includes(type) ? type : null
}

/** Fetch a remote image, following at most three redirects that each stay on public hosts. */
export async function fetchPublicImage(source: string, fetcher: typeof fetch = fetch): Promise<SearchImage | null> {
  let url = publicImageUrl(source)
  for (let hop = 0; url && hop < 4; hop++) {
    const response = await fetcher(preferJpegSource(url).href, { redirect: 'manual', signal: AbortSignal.timeout(8000), headers: { Accept: 'image/jpeg,image/png,image/*;q=0.8' }, cache: 'no-store' })
    if (response.status >= 300 && response.status < 400) { url = publicImageUrl(response.headers.get('location') || '', url.href); continue }
    const type = imageType(response.headers.get('content-type'))
    const length = Number(response.headers.get('content-length') || 0)
    if (!response.ok || !type || length > SEARCH_IMAGE_MAX_BYTES) return null
    const bytes = new Uint8Array(await response.arrayBuffer())
    return bytes.length && bytes.length <= SEARCH_IMAGE_MAX_BYTES ? { type, bytes } : null
  }
  return null
}

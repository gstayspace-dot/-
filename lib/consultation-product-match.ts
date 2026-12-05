import type { ImportProduct } from './consultation-order'

type SearchResult = { products: ImportProduct[]; hasMore: boolean }
let active = 0
const waiting: (() => void)[] = []
async function limitedSearch(query: string, signal: AbortSignal): Promise<SearchResult> {
  if (active >= 3) await new Promise<void>(resolve => waiting.push(resolve))
  else active++
  try {
    signal.throwIfAborted()
    const response = await fetch(`/api/admin/order-products?q=${encodeURIComponent(query)}&offset=0`, { signal })
    const data = await response.json()
    if (!response.ok || !Array.isArray(data.products) || typeof data.hasMore !== 'boolean') throw new Error('상품 검색에 실패했습니다.')
    return data
  } finally {
    const next = waiting.shift()
    if (next) next()
    else active--
  }
}

export async function matchConsultationProduct(keyword: string, option: string, signal: AbortSignal) {
  const query = keyword.trim()
  if (!query) return { products: [] as ImportProduct[], product: undefined as ImportProduct | undefined }
  // Only a unique match across the complete result set can be selected automatically.
  const fullQuery = [query, option.trim()].filter(Boolean).join(' ')
  const precise = await limitedSearch(fullQuery, signal)
  if (precise.products.length) return { products: precise.products, product: fullQuery.length <= 100 && precise.products.length === 1 && !precise.hasMore ? precise.products[0] : undefined }
  // A broader search offers choices but must never silently discard an unmatched option.
  const broad = option.trim() ? await limitedSearch(query, signal) : precise
  return { products: broad.products, product: undefined }
}

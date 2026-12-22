import 'server-only'
import { GET as catalogGET } from '@/app/api/catalog/route'
import { SANRIO_CHARACTERS, storefrontCategory, type SanrioCharacter } from './catalog-category'
import { SEARCH_ORIGIN } from './search-product-metadata'

// Search landing pages: 산리오MALL, each 산리오MALL character and each kitchen brand.
// They list exactly what the storefront lists, in the same order, by asking the
// same catalog route the storefront asks (no second copy of the filter rules).
export type CollectionProduct = { id: string; name: string; brand: string; category: string; livePrice: number; originalPrice: number; soldOut: boolean }
export type CollectionData = { products: CollectionProduct[]; total: number; brands: string[] }
type CatalogProduct = { id: string; name: string; brand?: string; category?: string; livePrice?: number; originalPrice?: number; isSoldOut?: boolean; quantity?: number }
type CatalogResponse = { products?: CatalogProduct[]; total?: number; brands?: string[]; hasMore?: boolean; nextOffset?: number }

export async function collectionProducts(query: Record<string, string>, limit: number): Promise<CollectionData | null> {
  const products: CollectionProduct[] = []
  let total = 0, brands: string[] = [], offset = 0
  while (products.length < limit) {
    const params = new URLSearchParams({ ...query, offset: String(offset) })
    const response = await catalogGET(new Request(`${SEARCH_ORIGIN}/api/catalog?${params}`))
    if (!response.ok) return null
    const data = await response.json() as CatalogResponse
    total = data.total ?? 0
    brands = data.brands ?? []
    for (const item of data.products ?? []) products.push({ id: item.id, name: item.name, brand: item.brand || '', category: item.category || '', livePrice: Number(item.livePrice) || 0, originalPrice: Number(item.originalPrice) || 0, soldOut: !!item.isSoldOut || (item.quantity ?? 1) <= 0 })
    if (!data.hasMore || !data.nextOffset || data.nextOffset <= offset) break
    offset = data.nextOffset
  }
  return { products: products.slice(0, limit), total, brands }
}

// Character pages; 'other' (no named character) gets no page.
export type CharacterPage = { id: Exclude<SanrioCharacter, 'other'>; name: string; sanrio: boolean }
export const CHARACTER_PAGES: CharacterPage[] = SANRIO_CHARACTERS.filter(c => c.id !== 'other').map(c => ({ id: c.id as Exclude<SanrioCharacter, 'other'>, name: c.name, sanrio: c.id !== 'chiikawa' }))
export function characterPage(slug: string) { return CHARACTER_PAGES.find(page => page.id === slug) ?? null }

export function brandPath(brand: string) { return `/brand/${encodeURIComponent(brand)}` }
export function brandFromParam(value: string) {
  try { return decodeURIComponent(value).trim() } catch { return value.trim() }
}

/** Every kitchen brand with visible products (산리오MALL brands are not kitchen brands). */
export async function kitchenBrands(): Promise<string[] | null> {
  const data = await collectionProducts({ mode: 'tab', tab: 'all' }, 1)
  return data ? data.brands.filter(brand => brand && !/산리오|sanrio/i.test(brand)) : null
}

/** The most common storefront categories among the listed products, for page copy. */
export function topCategories(products: CollectionProduct[], count = 3) {
  const tally = new Map<string, number>()
  for (const product of products) {
    const name = storefrontCategory(product.category)
    if (name && name !== '미분류' && name !== '기타') tally.set(name, (tally.get(name) || 0) + 1)
  }
  return Array.from(tally.entries()).sort((a, b) => b[1] - a[1]).slice(0, count).map(([name]) => name)
}

export async function collectionPaths(): Promise<string[]> {
  const brands = await kitchenBrands()
  return ['/sanrio', ...CHARACTER_PAGES.map(page => `/sanrio/${page.id}`), ...(brands ?? []).map(brandPath)]
}

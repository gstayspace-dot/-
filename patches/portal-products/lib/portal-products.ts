import 'server-only'
import { unstable_cache } from 'next/cache'
import { searchProducts, type SearchProduct } from './search-product-metadata'

export const PORTAL_PRODUCT_LIMIT = 12

/** Pure selection: visible representative products that have a photo, in shop order. */
export function pickPortalProducts(products: SearchProduct[] | null, limit = PORTAL_PRODUCT_LIMIT): SearchProduct[] {
  return (products || []).filter(product => product.hasImage && product.id && product.name).slice(0, limit)
}

// Same public visibility and bundle rules as the catalog (searchProducts). Cached for 5 minutes so the
// entrance page does not scan the product list on every visit; an empty list is never cached as final.
const cachedPortalProducts = unstable_cache(async () => {
  const products = await searchProducts()
  if (products === null) throw new Error('product list unavailable')
  return pickPortalProducts(products)
}, ['portal-products-v1'], { revalidate: 300 })

export async function portalProducts(): Promise<SearchProduct[]> {
  try { return await cachedPortalProducts() } catch { return [] }
}

import { searchProducts, SEARCH_ORIGIN } from '@/lib/search-product-metadata'
export const dynamic = 'force-dynamic'
function xmlText(value:string) { return value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;') }
export async function GET() {
  const products = await searchProducts()
  const paths = ['/', '/living-live', ...(products || []).map(product=>'/product/'+encodeURIComponent(product.id))]
  const urls = paths.map(path=>`<url><loc>${xmlText(SEARCH_ORIGIN+path)}</loc></url>`).join('')
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`,{headers:{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public, max-age=0, must-revalidate'}})
}

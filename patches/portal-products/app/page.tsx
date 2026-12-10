import { cookies } from 'next/headers'
import { readShopDesign } from '@/lib/shop-design-server'
import { ENTRY_COOKIE } from '@/lib/shop-design'
import StorefrontPage from './StorefrontPage'
import PrivatePortal from './components/PrivatePortal'
import PrivateStorefront from './components/PrivateStorefront'
import ShopDesignWatcher from './components/ShopDesignWatcher'
import PortalProducts from './components/PortalProducts'
import { homeSearchMetadata, SEARCH_ORIGIN } from '@/lib/search-product-metadata'
import { siteStructuredData, structuredDataScript } from '@/lib/structured-data'
import { portalProducts } from '@/lib/portal-products'
export async function generateMetadata() { return homeSearchMetadata() }
export const dynamic = 'force-dynamic'
// The shop's name and address, readable whichever screen (open shop or private
// entrance) the visitor is shown. It describes the site, never a product.
const SITE_DATA = structuredDataScript(siteStructuredData(SEARCH_ORIGIN))
function SiteData() {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: SITE_DATA }} />
}
export default async function Page({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const design = await readShopDesign()
  if (design.mode === 'normal') return <><ShopDesignWatcher design={design}/><SiteData/><StorefrontPage /></>
  if (cookies().get(ENTRY_COOKIE)?.value !== String(design.revision)) {
    const query = new URLSearchParams()
    for (const [key,value] of Object.entries(searchParams)) if (typeof value === 'string') query.set(key,value)
    // The entrance stays first; real representative product photos and links follow below it,
    // so visitors and search collectors (Naver) see the shop's products on the front page.
    const products = await portalProducts()
    return <><ShopDesignWatcher design={design}/><SiteData/><PrivatePortal returnTo={query.size ? '/?' + query : '/'} /><PortalProducts products={products}/></>
  }
  return <><ShopDesignWatcher design={design}/><SiteData/><PrivateStorefront><StorefrontPage privateShop /></PrivateStorefront></>
}

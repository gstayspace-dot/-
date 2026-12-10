import { cookies } from 'next/headers'
import { readShopDesign } from '@/lib/shop-design-server'
import { ENTRY_COOKIE } from '@/lib/shop-design'
import StorefrontPage from './StorefrontPage'
import PrivatePortal from './components/PrivatePortal'
import PrivateStorefront from './components/PrivateStorefront'
import ShopDesignWatcher from './components/ShopDesignWatcher'
import PortalProducts from './components/PortalProducts'
import { homeSearchMetadata } from '@/lib/search-product-metadata'
import { portalProducts } from '@/lib/portal-products'
export async function generateMetadata() { return homeSearchMetadata() }
export const dynamic = 'force-dynamic'
export default async function Page({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const design = await readShopDesign()
  if (design.mode === 'normal') return <><ShopDesignWatcher design={design}/><StorefrontPage /></>
  if (cookies().get(ENTRY_COOKIE)?.value !== String(design.revision)) {
    const query = new URLSearchParams()
    for (const [key,value] of Object.entries(searchParams)) if (typeof value === 'string') query.set(key,value)
    // The entrance stays first; real representative product photos and links follow below it,
    // so visitors and search collectors (Naver) see the shop's products on the front page.
    const products = await portalProducts()
    return <><ShopDesignWatcher design={design}/><PrivatePortal returnTo={query.size ? '/?' + query : '/'} /><PortalProducts products={products}/></>
  }
  return <><ShopDesignWatcher design={design}/><PrivateStorefront><StorefrontPage privateShop /></PrivateStorefront></>
}

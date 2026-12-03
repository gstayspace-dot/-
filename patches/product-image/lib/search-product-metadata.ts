import 'server-only'
import { cache } from 'react'
import type { Metadata } from 'next'
import { supabase, parseProductMetaRegistry, rowToProductSummary, compareProducts, BRAND_REGISTRY_PRODUCT_ID, CATEGORY_REGISTRY_PRODUCT_ID, PRODUCT_META_REGISTRY_PRODUCT_ID, type DbProduct } from './supabaseClient'
import { hasPurchaseChoices } from './purchase-config'
import { searchImagePath } from './search-image'

export const SEARCH_ORIGIN = 'https://xn--oi2bm5bw2c73c.com'
export const SHOP_TITLE = '리빙라방 / 주방.생활용품 시크릿몰'
const SHOP_DESCRIPTION = '공개되지 않았던 쇼핑의 문이 열립니다. 주방부터 생활용품까지, 특별함을 만나는 곳. 정해진 기간에만 열리는 특별한 쇼핑, 지금 안에서 만나보세요.'
export type SearchProduct = {id:string;name:string;hasImage:boolean;image:string}
const registries = [BRAND_REGISTRY_PRODUCT_ID,CATEGORY_REGISTRY_PRODUCT_ID,PRODUCT_META_REGISTRY_PRODUCT_ID]

// The same public visibility and bundle rules as the catalog. Never read image
// blobs, supplier records, customer data or prices into search metadata.
export const searchProducts = cache(async (): Promise<SearchProduct[] | null> => {
  if (process.env.COMMERCE_V2_ENABLED === 'true') return null
  try {
    const meta = await supabase.from('products').select('id,specs').eq('id',PRODUCT_META_REGISTRY_PRODUCT_ID).abortSignal(AbortSignal.timeout(2500)).maybeSingle()
    if (meta.error) return null
    const registry = parseProductMetaRegistry(meta.data?.specs)
    const groups = Object.entries(registry).filter(([,value])=>hasPurchaseChoices(value.purchaseConfig)).map(([id,value])=>({id,...value.purchaseConfig!}))
    const representatives = new Set(groups.map(group=>group.id))
    const members = new Set(groups.flatMap(group=>[...group.variants,...group.addons].filter(choice=>choice.productId!==group.id&&!representatives.has(choice.productId)).map(choice=>choice.productId)))
    const rows: DbProduct[] = [], images = new Set<string>()
    for(let offset=0;;offset+=500) {
      const [products,pictures] = await Promise.all([
        supabase.from('products').select('id,name,original_price,live_price,quantity,is_live,created_at,sort_order').order('id',{ascending:true}).range(offset,offset+499).abortSignal(AbortSignal.timeout(2500)),
        supabase.from('products').select('id').not('image_url','is',null).neq('image_url','').order('id',{ascending:true}).range(offset,offset+499).abortSignal(AbortSignal.timeout(2500)),
      ])
      if(products.error || pictures.error) return null
      rows.push(...(products.data || []) as DbProduct[])
      for(const picture of pictures.data || []) images.add(picture.id)
      if((products.data?.length || 0)<500 && (pictures.data?.length || 0)<500) break
    }
    return rows.filter(row=>!registries.includes(row.id)).map(row=>({...rowToProductSummary(row),...(registry[row.id] || {})})).filter(product=>product.isVisible&&!members.has(product.id)).sort((a,b)=>compareProducts(a,b)||a.id.localeCompare(b.id)).map(product=>({id:product.id,name:groups.find(group=>group.id===product.id)?.title||product.name,hasImage:images.has(product.id),image:SEARCH_ORIGIN+searchImagePath(product.id)}))
  } catch { return null }
})

// Fixed homepage representative image on this domain (1200x630 JPEG, served directly with 200).
// Search collectors (Naver) skip images that redirect to other hosts or plain http, and a picture
// that changes with product order never settles as the site thumbnail.
export const HOME_SEARCH_IMAGE = {url:SEARCH_ORIGIN+'/og/home.jpg',width:1200,height:630,type:'image/jpeg',alt:'리빙라방 대표 상품 - 네오플램 대니쉬 IH 냄비&팬'}

export async function homeSearchMetadata(): Promise<Metadata> {
  const images = [HOME_SEARCH_IMAGE]
  return {title:SHOP_TITLE,description:SHOP_DESCRIPTION,alternates:{canonical:SEARCH_ORIGIN+'/'},robots:{index:true,follow:true,'max-image-preview':'large'},openGraph:{type:'website',url:SEARCH_ORIGIN+'/',siteName:'리빙라방',locale:'ko_KR',title:SHOP_TITLE,description:SHOP_DESCRIPTION,images},twitter:{card:'summary_large_image',title:SHOP_TITLE,description:SHOP_DESCRIPTION,images:images.map(image=>image.url)}}
}

export async function productSearchMetadata(id: string): Promise<Metadata> {
  const canonical = `${SEARCH_ORIGIN}/product/${encodeURIComponent(id)}`
  const fallback: Metadata = {alternates:{canonical}}
  const products = await searchProducts()
  if(products === null) return fallback
  const product = products.find(item=>item.id===id)
  if(!product) return {...fallback,robots:{index:false,follow:true}}
  const title = `${product.name} | 리빙라방`
  const description = `${product.name}. 리빙라방에서 상품 사진과 상세정보를 확인하세요.`
  const images = product.hasImage?[{url:product.image,alt:product.name}]:[]
  return {...fallback,title,description,robots:{index:true,follow:true,'max-image-preview':'large'},openGraph:{type:'website',url:canonical,siteName:'리빙라방',locale:'ko_KR',title,description,images},twitter:{card:'summary_large_image',title,description,images:images.map(image=>image.url)}}
}

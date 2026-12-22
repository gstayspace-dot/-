import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import SeoCollection from '@/app/components/SeoCollection'
import { brandFromParam, brandPath, collectionProducts, kitchenBrands, topCategories, type CollectionData } from '@/lib/seo-collections'
import { SEARCH_ORIGIN } from '@/lib/search-product-metadata'
import { searchImagePath } from '@/lib/search-image'
export const dynamic = 'force-dynamic'

function copy(brand: string, result: CollectionData) {
  const kinds = topCategories(result.products)
  const title = `${brand} 주방용품 특가${kinds.length ? ` - ${kinds.join('·')}` : ''} | 리빙라방`
  const heading = `${brand} 주방용품`
  const intro = `${brand}${kinds.length ? ` ${kinds.join('·')}` : ''} 등 ${result.total.toLocaleString()}개 상품을 리빙라방 시크릿몰 특가로 만나보세요. 가입 없이 바로 구매할 수 있어요.`
  return { title, heading, intro }
}
async function load(param: string) {
  const brand = brandFromParam(param)
  const brands = await kitchenBrands()
  if (brands === null) throw new Error('브랜드 목록을 불러오지 못했습니다.')
  if (!brands.includes(brand)) return null
  const result = await collectionProducts({ mode: 'brand', brand }, 60)
  if (!result) throw new Error('상품을 불러오지 못했습니다.')
  return result.total ? { brand, brands, result } : null
}

export async function generateMetadata({ params }: { params: { brand: string } }): Promise<Metadata> {
  const found = await load(params.brand)
  if (!found) return { robots: { index: false, follow: true } }
  const { title, intro } = copy(found.brand, found.result)
  const url = SEARCH_ORIGIN + brandPath(found.brand)
  const images = found.result.products[0] ? [{ url: SEARCH_ORIGIN + searchImagePath(found.result.products[0].id), alt: found.result.products[0].name }] : []
  return { title, description: intro, alternates: { canonical: url }, robots: { index: true, follow: true, 'max-image-preview': 'large' }, openGraph: { type: 'website', url, siteName: '리빙라방', locale: 'ko_KR', title, description: intro, images }, twitter: { card: 'summary_large_image', title, description: intro, images: images.map(image => image.url) } }
}

export default async function Page({ params }: { params: { brand: string } }) {
  const found = await load(params.brand)
  if (!found) notFound()
  const { heading, intro } = copy(found.brand, found.result)
  return <SeoCollection path={brandPath(found.brand)} heading={heading} intro={intro} products={found.result.products} total={found.result.total} more={{ href: `/?tab=brand&brand=${encodeURIComponent(found.brand)}`, label: `${found.brand} 전체 상품 보기` }} related={[{ title: '다른 브랜드', links: found.brands.filter(other => other !== found.brand).map(other => ({ href: brandPath(other), label: other })) }, { title: '산리오MALL', links: [{ href: '/sanrio', label: '산리오MALL 정품 특가' }] }]} />
}

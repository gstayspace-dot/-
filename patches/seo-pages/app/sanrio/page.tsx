import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import SeoCollection from '@/app/components/SeoCollection'
import { CHARACTER_PAGES, collectionProducts } from '@/lib/seo-collections'
import { SEARCH_ORIGIN } from '@/lib/search-product-metadata'
import { searchImagePath } from '@/lib/search-image'
export const dynamic = 'force-dynamic'

const TITLE = '산리오 정품 특가 - 헬로키티·시나모롤·쿠로미 굿즈 | 리빙라방'
const HEADING = '산리오MALL 정품 특가'
const INTRO = '헬로키티, 시나모롤, 쿠로미, 마이멜로디, 포차코 등 산리오 캐릭터 도시락·식판, 컵·텀블러, 가방·파우치, 키링을 최저가로 만나보세요. 배송비 4,000원은 배송처별로 주문당 1회만 붙어요.'

// The products the 산리오MALL tab opens with (its first page, same order).
async function data() { return collectionProducts({ mode: 'tab', tab: 'sanrio' }, 24) }

export async function generateMetadata(): Promise<Metadata> {
  const result = await data()
  const url = SEARCH_ORIGIN + '/sanrio'
  const images = result?.products[0] ? [{ url: SEARCH_ORIGIN + searchImagePath(result.products[0].id), alt: result.products[0].name }] : []
  return { title: TITLE, description: INTRO, alternates: { canonical: url }, robots: { index: true, follow: true, 'max-image-preview': 'large' }, openGraph: { type: 'website', url, siteName: '리빙라방', locale: 'ko_KR', title: TITLE, description: INTRO, images }, twitter: { card: 'summary_large_image', title: TITLE, description: INTRO, images: images.map(image => image.url) } }
}

export default async function Page() {
  const result = await data()
  if (!result) throw new Error('산리오MALL 상품을 불러오지 못했습니다.')
  if (!result.total) notFound()
  return <SeoCollection path="/sanrio" heading={HEADING} intro={INTRO} products={result.products} total={result.total} more={{ href: '/?tab=sanrio', label: '산리오MALL 전체 상품 보기' }} related={[{ title: '캐릭터별로 보기', links: CHARACTER_PAGES.map(page => ({ href: `/sanrio/${page.id}`, label: page.name })) }]} />
}

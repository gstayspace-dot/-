import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import SeoCollection from '@/app/components/SeoCollection'
import { CHARACTER_PAGES, characterPage, collectionProducts, type CharacterPage } from '@/lib/seo-collections'
import { SEARCH_ORIGIN } from '@/lib/search-product-metadata'
import { searchImagePath } from '@/lib/search-image'
export const dynamic = 'force-dynamic'

function copy(page: CharacterPage, total: number) {
  const title = `${page.name} 굿즈 ${page.sanrio ? '정품 ' : ''}특가 - 도시락·텀블러·파우치 | 리빙라방`
  const heading = `${page.name} 굿즈 모음`
  const intro = `${page.sanrio ? '산리오 정품 ' : ''}${page.name} 도시락, 컵·텀블러, 가방·파우치, 키링 등 ${total.toLocaleString()}개 상품을 리빙라방 특가로 만나보세요. 배송비 4,000원은 배송처별로 주문당 1회만 붙어요.`
  return { title, heading, intro }
}
async function data(page: CharacterPage) { return collectionProducts({ mode: 'tab', tab: 'sanrio', char: page.id }, 48) }

export async function generateMetadata({ params }: { params: { character: string } }): Promise<Metadata> {
  const page = characterPage(params.character)
  if (!page) return { robots: { index: false, follow: true } }
  const result = await data(page)
  const { title, intro } = copy(page, result?.total ?? 0)
  const url = `${SEARCH_ORIGIN}/sanrio/${page.id}`
  const images = result?.products[0] ? [{ url: SEARCH_ORIGIN + searchImagePath(result.products[0].id), alt: result.products[0].name }] : []
  return { title, description: intro, alternates: { canonical: url }, robots: { index: true, follow: true, 'max-image-preview': 'large' }, openGraph: { type: 'website', url, siteName: '리빙라방', locale: 'ko_KR', title, description: intro, images }, twitter: { card: 'summary_large_image', title, description: intro, images: images.map(image => image.url) } }
}

export default async function Page({ params }: { params: { character: string } }) {
  const page = characterPage(params.character)
  if (!page) notFound()
  const result = await data(page)
  if (!result) throw new Error('상품을 불러오지 못했습니다.')
  if (!result.total) notFound()
  const { heading, intro } = copy(page, result.total)
  return <SeoCollection path={`/sanrio/${page.id}`} heading={heading} intro={intro} products={result.products} total={result.total} more={{ href: `/?tab=sanrio&char=${page.id}`, label: `${page.name} 전체 상품 보기` }} related={[{ title: '다른 캐릭터', links: [{ href: '/sanrio', label: '산리오MALL 전체' }, ...CHARACTER_PAGES.filter(other => other.id !== page.id).map(other => ({ href: `/sanrio/${other.id}`, label: other.name }))] }]} />
}

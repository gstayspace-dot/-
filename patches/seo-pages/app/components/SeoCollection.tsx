import Link from 'next/link'
import { structuredDataScript } from '@/lib/structured-data'
import { searchImagePath } from '@/lib/search-image'
import { SEARCH_ORIGIN } from '@/lib/search-product-metadata'
import type { CollectionProduct } from '@/lib/seo-collections'

type PageLink = { href: string; label: string }

// A plain, server-rendered product list for search visitors and collectors: the
// heading and copy say what the page is, every product links to its own page.
export default function SeoCollection({ path, heading, intro, products, total, more, related }: { path: string; heading: string; intro: string; products: CollectionProduct[]; total: number; more: PageLink; related: { title: string; links: PageLink[] }[] }) {
  const url = SEARCH_ORIGIN + path
  const data = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: heading,
    description: intro,
    url,
    isPartOf: { '@type': 'WebSite', name: '리빙라방', url: SEARCH_ORIGIN + '/' },
    mainEntity: { '@type': 'ItemList', numberOfItems: total, itemListElement: products.map((product, index) => ({ '@type': 'ListItem', position: index + 1, url: `${SEARCH_ORIGIN}/product/${encodeURIComponent(product.id)}`, name: product.name })) },
  }
  return (
    <main data-seo-collection className="min-h-screen bg-white px-4 pb-16 text-neutral-900 sm:px-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredDataScript(data) }} />
      <div className="mx-auto max-w-5xl">
        <header className="flex items-center justify-between py-5">
          <Link href="/" className="text-xl font-extrabold tracking-tight">리빙라방</Link>
          <Link href={more.href} className="rounded-full bg-neutral-900 px-4 py-2 text-sm font-bold text-white">쇼핑하러 가기</Link>
        </header>
        <h1 className="mt-4 text-2xl font-extrabold leading-tight sm:text-4xl">{heading}</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-neutral-600 sm:text-lg" style={{ wordBreak: 'keep-all' }}>{intro}</p>
        <p className="mt-6 text-sm text-neutral-500">상품 <strong className="text-neutral-900">{total.toLocaleString()}</strong>개{products.length < total ? ` 중 ${products.length}개` : ''}</p>
        <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-4 sm:gap-x-5">
          {products.map(product => {
            const discount = product.originalPrice > product.livePrice && product.livePrice > 0 ? Math.round((1 - product.livePrice / product.originalPrice) * 100) : 0
            return (
              <li key={product.id}>
                <Link href={`/product/${encodeURIComponent(product.id)}`} className="block">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={searchImagePath(product.id)} alt={product.name} loading="lazy" width={400} height={400} className="aspect-square w-full rounded-2xl bg-neutral-100 object-cover" />
                  <span className="mt-2 line-clamp-2 block text-[14px] font-semibold leading-snug sm:text-base">{product.name}</span>
                  <span className="mt-1 block text-[15px] font-extrabold sm:text-lg">
                    {discount > 0 && <span className="mr-1 text-rose-500">{discount}%</span>}
                    {product.livePrice > 0 ? `${product.livePrice.toLocaleString()}원` : '가격 확인'}
                    {product.soldOut && <span className="ml-2 align-middle text-xs font-bold text-neutral-400">품절</span>}
                  </span>
                  {discount > 0 && <span className="block text-xs text-neutral-400 line-through">{product.originalPrice.toLocaleString()}원</span>}
                </Link>
              </li>
            )
          })}
        </ul>
        <div className="mt-10 text-center">
          <Link href={more.href} className="inline-flex min-h-12 items-center justify-center rounded-full bg-neutral-900 px-6 text-base font-bold text-white">{more.label}</Link>
        </div>
        {related.filter(group => group.links.length).map(group => (
          <nav key={group.title} aria-label={group.title} className="mt-10">
            <h2 className="text-base font-extrabold">{group.title}</h2>
            <ul className="mt-3 flex flex-wrap gap-2">
              {group.links.map(link => <li key={link.href}><Link href={link.href} className="inline-block rounded-full border border-neutral-200 px-3 py-1.5 text-sm text-neutral-700">{link.label}</Link></li>)}
            </ul>
          </nav>
        ))}
      </div>
    </main>
  )
}

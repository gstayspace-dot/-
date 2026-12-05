'use client'
import { saveCatalogPosition } from '@/lib/catalog-history'
import { allowCustomerDeparture } from '@/lib/customer-navigation'
import { PrivateLogo } from './components/PrivatePortal'
import { PrivateCollection } from './components/PrivateStorefront'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import type { Product } from '@/lib/types'
import { getCart, getCartCount } from '@/lib/cart-store'
import { BUSINESS_INFO, BANK_INFO } from '@/lib/business-info'
import CustomerChat from './components/CustomerChat'
import { DEFAULT_CATALOG_VIEW, readCatalogView, catalogViewUrl, type CatalogView } from '@/lib/catalog-navigation'

type Tab = 'live' | 'new' | 'best' | 'brand' | 'all'
const TABS: { id: Tab; name: string }[] = [{id:'live',name:'라이브 특가'},{id:'new',name:'신제품'},{id:'best',name:'베스트'},{id:'brand',name:'브랜드'},{id:'all',name:'전체상품'}]
const CATEGORIES = ['냄비','프라이팬','칼&가위','도자기','도마','주방가전','생활용품','기타']

export default function HomePage({ privateShop = false }: { privateShop?: boolean }) {
  const [view, setView] = useState<CatalogView>(DEFAULT_CATALOG_VIEW)
  const { tab, brand, category, query, sort } = view
  const [ready, setReady] = useState(false)
  const restore = useRef<{ count: number; scroll: number } | null>(null)
  const [products, setProducts] = useState<Product[]>([])
  const [brands, setBrands] = useState<string[]>([])
  const [categories, setCategories] = useState<string[]>([])
  const [categoryCounts, setCategoryCounts] = useState<Record<string,number>>({})
  const [search, setSearch] = useState('')
  const [total, setTotal] = useState(0)
  const [nextOffset, setNextOffset] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [cartCount, setCartCount] = useState(0)
  const [menu, setMenu] = useState(false)
  const [showChat, setShowChat] = useState(false)
  const request = useRef<AbortController | null>(null)
  const generation = useRef(0)

  useEffect(() => {
    const update = () => setCartCount(getCartCount(getCart()))
    update(); window.addEventListener('storage', update); document.addEventListener('visibilitychange', update)
    if (new URLSearchParams(location.search).get('chat') === '1') setShowChat(true)
    return () => { window.removeEventListener('storage', update); document.removeEventListener('visibilitychange', update) }
  }, [])
  useEffect(() => { if (showChat) document.getElementById('chat-section')?.scrollIntoView({ behavior:'smooth' }) }, [showChat])
  // Store only navigation metadata, never product/customer data, in this entry.
  function rememberPosition() {
    if (!ready || loading || restore.current) return
    saveCatalogPosition(window, products.length, window.scrollY)
  }
  useEffect(() => {
    function restoreLocation() {
      const saved = window.history.state?.livingCatalog
      restore.current = { count: Number.isSafeInteger(saved?.count) && saved.count > 0 ? saved.count : 24,
        scroll: Number.isFinite(saved?.scroll) && saved.scroll > 0 ? saved.scroll : 0 }
      const next = readCatalogView(window.location.search)
      setView(next); setSearch(next.query); setReady(true); setRetry(value => value + 1)
    }
    restoreLocation()
    window.addEventListener('popstate', restoreLocation)
    return () => window.removeEventListener('popstate', restoreLocation)
  }, [])
  useEffect(() => {
    let frame = 0
    const save = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(rememberPosition) }
    window.addEventListener('scroll', save, { passive: true })
    document.addEventListener('click', rememberPosition, true)
    return () => { cancelAnimationFrame(frame); window.removeEventListener('scroll', save); document.removeEventListener('click', rememberPosition, true) }
  })
  useEffect(() => {
    if (loading || !restore.current || error) return
    const saved = restore.current
    const frame = requestAnimationFrame(() => { window.scrollTo({ top: saved.scroll, behavior: 'auto' }); restore.current = null })
    return () => cancelAnimationFrame(frame)
  }, [loading, products, error])
  function navigate(next: CatalogView) {
    rememberPosition()
    const url = catalogViewUrl(next, window.location.search)
    if (url !== window.location.pathname + window.location.search) {
      // Let Next.js synchronize its URL and route tree. Copying its private
      // history markers here bypasses that synchronization during navigation.
      try {
        window.history.pushState({ livingCatalog: { count: 24, scroll: window.scrollY } }, '', url)
      } catch {
        // A WebKit history quota must not crash product search. Use the same-origin URL.
        allowCustomerDeparture(); window.location.assign(url); return
      }
    }
    restore.current = null
    setView(next); setSearch(next.query); setMenu(false); setRetry(value => value + 1)
  }
  async function load(offset = 0, append = false) {
    request.current?.abort()
    const controller = new AbortController(); request.current = controller
    const id = ++generation.current
    setLoading(true); setError('')
    try {
      const mode = query ? 'search' : category ? 'category' : tab === 'brand' && brand ? 'brand' : 'tab'
      const params = new URLSearchParams({ mode, tab, brand: tab === 'brand' ? brand : '', category, q: query, sort, offset: String(offset) })
      let collected: Product[] = []
      let data
      const target = append ? 0 : restore.current?.count || 24
      do {
        const res = await fetch(`/api/catalog?${params}`, { cache:'no-store', signal:controller.signal })
        data = await res.json()
        if (!res.ok) throw new Error(data.error || '상품 조회 실패')
        collected = collected.concat(data.products)
        if (!data.hasMore || data.nextOffset <= Number(params.get('offset')) || collected.length >= target) break
        params.set('offset', String(data.nextOffset))
      } while (!controller.signal.aborted)
      data.products = collected
      if (generation.current !== id) return
      setProducts(prev => append ? Array.from(new Map([...prev, ...data.products].map((p:Product) => [p.id,p])).values()) : data.products)
      setBrands(data.brands); setCategories(data.categories); setCategoryCounts(data.categoryCounts || {}); setTotal(data.total); setNextOffset(data.nextOffset); setHasMore(data.hasMore)
    } catch (err) { if (!controller.signal.aborted && id === generation.current) setError(err instanceof Error ? err.message : '상품을 불러오지 못했습니다.') }
    finally { if (id === generation.current) setLoading(false) }
  }
  useEffect(() => {
    if (!ready) return
    setProducts([]); setTotal(0); setHasMore(false); void load()
    return () => { request.current?.abort(); ++generation.current }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready,tab,brand,category,query,sort,retry])
  function selectTab(id: Tab) {
    navigate({ ...DEFAULT_CATALOG_VIEW, tab: id, sort: id === 'new' ? 'new' : 'recommended' })
  }
  function selectCategory(value: string) {
    navigate({ ...DEFAULT_CATALOG_VIEW, category: category === value ? '' : value })
  }
  function selectBrand(value: string) {
    navigate({ ...DEFAULT_CATALOG_VIEW, tab: 'brand', brand: value })
  }
  function runSearch(value: string) {
    navigate({ ...DEFAULT_CATALOG_VIEW, query: value.trim() })
  }
  function resetHome() {
    navigate(DEFAULT_CATALOG_VIEW); setShowChat(false)
    window.scrollTo({ top: 0, behavior: 'auto' })
  }
  const categoryOptions = [...CATEGORIES.filter(value => categories.includes(value)), ...categories.filter(value => !CATEGORIES.includes(value))]
  const searchForm = (<form role="search" onSubmit={e => {e.preventDefault();runSearch(search)}} className="flex items-center mt-7 sm:mt-8 max-w-2xl rounded-full bg-neutral-50 border border-neutral-200 px-5 py-2.5 sm:py-3">
          <input aria-label="제품 검색" enterKeyHint="search" onKeyDown={event => { if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault() }} placeholder={privateShop ? "상품을 검색해 보세요" : "검색어를 입력하세요"} value={search} onChange={e => setSearch(e.target.value)} className="min-w-0 flex-1 bg-transparent outline-none text-base sm:text-xl"/>
          {search && <button type="button" aria-label="검색 초기화" onClick={() => runSearch('')} className="px-2 text-neutral-400">×</button>}
          <button type="submit" aria-label="검색" className="text-orange-500 p-1"><svg width="27" height="27" viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="2.5"><circle cx="12" cy="12" r="8"/><path d="m18 18 8 8"/></svg></button>
        </form>)
  return <div className="min-h-screen bg-white text-neutral-900">
    <div className="mx-auto max-w-5xl">
      {privateShop && <div data-private-announcement className="text-center py-2 text-xs tracking-widest">PRIVATE SHOP · 입장 완료</div>}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-neutral-100 pt-[env(safe-area-inset-top)]">
        <div data-private-masthead={privateShop || undefined} className="relative flex items-center justify-between h-24 sm:h-28 px-5 sm:px-8">
          <button aria-label="메뉴" aria-expanded={menu} onClick={() => setMenu(!menu)} className="p-2 -ml-2"><svg width="28" height="28" viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="2.3"><path d="M2 6h24M2 14h24M2 22h24"/></svg></button>
          <Link href="/" onClick={e => { e.preventDefault(); resetHome() }} className="absolute left-1/2 -translate-x-1/2 text-2xl sm:text-4xl font-black tracking-tighter whitespace-nowrap">{privateShop ? <PrivateLogo/> : '리빙라방'}</Link>
          <div className="flex items-center gap-3 sm:gap-5">
            <Link href="/cart" aria-label={`장바구니 ${cartCount}개`} className="relative"><svg width="30" height="30" viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M1 3h4l4 17h14l3-12H7"/><circle cx="11" cy="25" r="1"/><circle cx="22" cy="25" r="1"/></svg><span className="absolute -top-2 -right-2 bg-neutral-700 text-white rounded-full min-w-4 h-4 text-[10px] text-center px-1">{cartCount}</span></Link>
            <Link href="/my-orders" className="font-black text-base sm:text-2xl">MY</Link>
          </div>
        </div>
        {privateShop && <><PrivateCollection/>{searchForm}</>}
        <nav aria-label="상품 탭" className="grid grid-cols-5 px-2 sm:px-5">
          {TABS.map(item => <button key={item.id} onClick={() => selectTab(item.id)} aria-pressed={tab === item.id} className={`py-4 sm:py-5 text-[14px] sm:text-2xl font-extrabold whitespace-nowrap border-b-[3px] transition-colors ${tab === item.id ? 'border-orange-500 text-orange-600' : 'border-transparent'}`}>{item.name}</button>)}
        </nav>
        {menu && <div className="absolute top-full left-0 right-0 p-5 bg-white border-b shadow-lg space-y-4"><div className="flex flex-wrap gap-4">{TABS.map(item => <button key={item.id} onClick={() => selectTab(item.id)}>{item.name}</button>)}</div><div className="flex gap-5 text-sm"><Link href="/my-orders">내 주문</Link><button onClick={() => {setShowChat(true);setMenu(false)}}>상담하기</button><Link href="/admin/products">관리자</Link></div></div>}
      </header>
      <main className="px-4 sm:px-8 pb-12">
        {!privateShop && searchForm}
        {tab === 'brand' && <div className="mt-6 flex gap-2 flex-wrap" aria-label="브랜드 선택">{['',...brands].map(value => <button key={value} onClick={() => selectBrand(value)} aria-pressed={brand === value} className={`px-4 py-2 rounded-full text-sm border ${brand === value ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-200'}`}>{value || '전체 브랜드'}</button>)}{!brands.length && !loading && <p className="text-sm text-neutral-500">등록된 브랜드가 없습니다.</p>}</div>}
        <div aria-label="제품군" className="grid grid-cols-4 gap-2 sm:gap-3 mt-10 sm:mt-16">
          {categoryOptions.map(value => <button key={value} onClick={() => selectCategory(value)} aria-label={value} title={`${categoryCounts[value] || 0}개 상품`} aria-pressed={category === value} className={`rounded-full px-1 py-3 sm:py-4 text-[13px] sm:text-xl font-bold ${category === value ? 'bg-orange-50 text-orange-600 ring-1 ring-orange-300' : 'bg-neutral-50 text-neutral-500'}`}>{value}<span aria-hidden="true" className="ml-1 text-[11px] sm:text-sm text-neutral-400">{categoryCounts[value] || 0}</span></button>)}
        </div>
        {(category || query || brand) && <div className="mt-4 flex items-center gap-3 text-sm text-neutral-500"><span aria-live="polite">{query ? `전체상품에서 “${query}” 검색` : brand ? `${brand} 브랜드 전체 상품` : `${category} 전체 상품`}</span><button onClick={resetHome} className="underline">필터 해제</button></div>}
        <div className="flex justify-between items-center gap-3 mt-5 mb-10 sm:mb-16">
          <p className="flex items-center gap-2 text-neutral-400 text-sm sm:text-xl"><strong className="border border-neutral-200 rounded-lg px-3 py-1.5 text-neutral-900 text-base sm:text-2xl">{loading && !products.length ? '…' : total.toLocaleString()}</strong> Items</p>
          <select aria-label="상품 정렬" value={sort} disabled={tab === 'new'} onChange={e => navigate({ ...view, sort: e.target.value })} className="bg-white text-sm sm:text-lg py-2 max-w-[150px]"><option value="recommended">추천순</option><option value="new">신상품순</option><option value="price-low">낮은 가격순</option><option value="price-high">높은 가격순</option></select>
        </div>
        {error && <div role="alert" className="p-5 rounded-xl bg-orange-50 text-center text-sm">{error}<button className="ml-3 underline" onClick={() => setRetry(v => v+1)}>다시 시도</button></div>}
        <div className="grid grid-cols-2 gap-x-3 sm:gap-x-6 gap-y-10 sm:gap-y-16" aria-busy={loading}>
          {products.map(product => <Link href={`/product/${product.id}`} key={product.id} className="min-w-0 group">
            <div className="relative aspect-square rounded-2xl sm:rounded-3xl overflow-hidden bg-neutral-50"><span aria-hidden="true" className="absolute inset-0 flex items-center justify-center text-xs text-neutral-300">LIVING LABANG</span><img src={product.imageUrl} alt={product.name} loading="lazy" onError={e => { e.currentTarget.style.visibility = 'hidden'; e.currentTarget.parentElement?.setAttribute('data-image-missing', 'true') }} className="relative z-10 w-full h-full object-contain bg-white transition-transform duration-300 group-hover:scale-105"/>{product.isLive && <span className="absolute z-20 left-2 top-2 rounded bg-orange-500 px-2 py-1 text-[10px] sm:text-xs text-white font-bold">LIVE 특가</span>}</div>
            <h2 className="mt-4 text-[15px] sm:text-xl font-bold leading-relaxed break-keep">{product.name}</h2>
            <p className="mt-2 font-extrabold text-base sm:text-xl">{product.livePrice.toLocaleString()}원</p>
            {product.originalPrice > product.livePrice && <p className="mt-1 text-xs sm:text-sm text-neutral-400 line-through">{product.originalPrice.toLocaleString()}원</p>}
          </Link>)}
        </div>
        {loading && <p role="status" className="text-center py-12 text-neutral-400">상품을 불러오는 중입니다…</p>}
        {!loading && !error && !products.length && <div className="text-center py-16 text-neutral-500"><p>{tab === 'live' ? '현재 라이브 특가 상품이 없습니다.' : tab === 'best' ? '등록된 베스트 상품이 없습니다.' : '조건에 맞는 상품이 없습니다.'}</p><button onClick={resetHome} className="mt-4 underline text-sm">전체상품 보기</button></div>}
        {hasMore && !loading && <button onClick={() => void load(nextOffset,true)} className="mt-10 w-full rounded-xl border border-neutral-200 py-4 font-bold">상품 더 보기</button>}
      </main>
      {showChat && <CustomerChat/>}
      <footer className="border-t border-neutral-100 px-5 py-8 pb-24 text-xs text-neutral-400 leading-6">
        <p className="font-bold">{BUSINESS_INFO.name} · 대표 {BUSINESS_INFO.representative}</p><p>사업자등록번호 {BUSINESS_INFO.registrationNumber}</p><p>{BUSINESS_INFO.address}</p><p>고객센터 {BUSINESS_INFO.phone}</p><p>{BANK_INFO.name} {BANK_INFO.account} / {BANK_INFO.holder}</p><div className="flex gap-3 mt-3"><Link href="/policy/terms">이용약관</Link><Link href="/policy/privacy">개인정보처리방침</Link><Link href="/policy/refund">교환/환불</Link><Link href="/admin/products">관리자</Link></div>
      </footer>
    </div>
    <div className="fixed right-4 bottom-6 z-40 flex flex-col gap-3"><button onClick={() => {setShowChat(true);document.getElementById('chat-section')?.scrollIntoView({behavior:'smooth'})}} className="rounded-full bg-yellow-300 w-14 h-14 shadow-md text-sm font-black" aria-label="채팅 상담">상담</button><button onClick={() => window.scrollTo({top:0,behavior:'smooth'})} className="rounded-full bg-white border border-neutral-200 w-14 h-14 shadow-md text-2xl" aria-label="맨 위로">↑</button></div>
  </div>
}

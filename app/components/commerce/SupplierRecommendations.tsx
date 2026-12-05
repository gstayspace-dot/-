'use client'
import { useEffect, useState } from 'react'
import type { Product } from '@/lib/types'
import type { ShippingGroup } from '@/lib/commerce/types'
type RecommendedProduct = Product & { recommendationPrice: number; requiresOptions: boolean }
export default function SupplierRecommendations({ group, excluded, onAdd, busy }: { group: ShippingGroup; excluded: string; onAdd: (product: Product) => void; busy: boolean }) {
  const [products, setProducts] = useState<RecommendedProduct[]>([]), [error, setError] = useState(''), [retry, setRetry] = useState(0), [loading, setLoading] = useState(true)
  useEffect(() => {
    const controller = new AbortController()
    setProducts([]); setError(''); setLoading(true)
    fetch(`/api/products/recommendations?supplierId=${encodeURIComponent(group.supplierId)}&remaining=${group.remaining}&exclude=${encodeURIComponent(excluded)}`, { cache: 'no-store', signal: controller.signal })
      .then(async r => { const data = await r.json(); if (!r.ok) throw new Error(); if (!controller.signal.aborted) setProducts(data.products ?? []) })
      .catch(() => { if (!controller.signal.aborted) setError('추천 상품을 불러오지 못했습니다.') }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [group.supplierId, group.remaining, excluded, retry])
  return <div className="space-y-3 border-t border-gray-100 p-4">
    <p className="text-xs leading-relaxed text-gray-600">{group.supplierName} 무료배송까지 {group.remaining.toLocaleString()}원 남았습니다. 함께 담기 좋은 추천 상품을 확인해 보세요.</p>
    {error && <p className="text-xs text-gray-500">{error} <button type="button" onClick={() => setRetry(n => n + 1)} className="font-bold underline">다시 시도</button></p>}
    <div className="grid grid-cols-3 gap-2">{products.map(p => <div key={p.id} className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-gray-200 bg-white">
      <a href={`/product/${p.id}`} className="flex h-20 items-center justify-center bg-gray-50">{p.imageUrl ? <img src={p.imageUrl} alt={p.name} loading="lazy" className="h-full w-full object-contain" /> : <span className="text-2xl">🛍</span>}</a>
      <div className="flex flex-1 flex-col gap-2 p-2"><a href={`/product/${p.id}`} className="line-clamp-2 text-xs font-semibold text-gray-800">{p.name}</a><span className="text-xs font-bold text-orange-700">{p.recommendationPrice.toLocaleString()}원{p.requiresOptions ? '~' : ''}</span><button type="button" disabled={busy} aria-label={`${p.name} 담기`} onClick={() => onAdd(p)} className="mt-auto rounded-lg border border-orange-200 py-2 text-xs font-bold text-orange-700 disabled:opacity-40">+ 담기</button></div>
    </div>)}</div>
    {!products.length && !error && <p className="text-xs text-gray-400">{loading ? '함께 담을 수 있는 상품을 확인하고 있습니다.' : '현재 추천할 수 있는 동일 출고지 상품이 없습니다.'}</p>}
  </div>
}

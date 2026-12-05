'use client'
import { useEffect, useState } from 'react'
export default function ProductShippingInfo({ productId }: { productId: string }) {
  const [info, setInfo] = useState<{ supplierName: string; shippingFee: number; freeShippingThreshold: number } | null>(null)
  useEffect(() => { let cancelled = false; setInfo(null); fetch(`/api/products/${productId}/shipping`, { cache: 'no-store' }).then(async response => { if (response.ok) { const data = await response.json(); if (!cancelled) setInfo(data) } }).catch(() => {}); return () => { cancelled = true } }, [productId])
  return <div className="px-5 py-4 border-t border-blue-100 bg-blue-50/40 text-sm">
    <p className="font-bold text-gray-800">배송 안내{info ? ` · ${info.supplierName}` : ''}</p>
    <p className="mt-2 text-xs text-gray-600">같은 배송처 상품끼리 합산해 {info?.freeShippingThreshold.toLocaleString() ?? '50,000'}원 이상 무료배송{info ? `, 미만은 ${info.shippingFee.toLocaleString()}원` : ''}입니다. 다른 배송처 상품은 배송비를 각각 계산합니다.</p>
    <a href="/cart" className="inline-block mt-2 text-xs text-blue-700 underline">장바구니에서 배송비와 같은 배송처 추천상품 확인</a>
  </div>
}

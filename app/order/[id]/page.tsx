'use client'
import { useEffect, useState } from 'react'
import { readOrderAccess, type OrderResult } from '@/lib/commerce/checkout'
import { OrderReceipt } from '@/app/components/commerce/OrderSummary'
export default function OrderDetailPage({ params }: { params: { id: string } }) {
  const [result, setResult] = useState<OrderResult | null>(null), [error, setError] = useState(''), [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController(); setError('')
    const access = readOrderAccess(params.id)
    if (!access?.accessToken) { setError('이 주문을 접수한 브라우저에서 주문 상세를 확인해 주세요.'); return }
    fetch(`/api/orders/${params.id}`, { cache: 'no-store', headers: { Authorization: `Bearer ${access.accessToken}` }, signal: controller.signal }).then(async r => { const data = await r.json(); if (!r.ok) throw new Error(data.error ?? '주문 상세를 불러오지 못했습니다.'); if (!controller.signal.aborted) setResult(data) }).catch(err => { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : '주문 상세를 불러오지 못했습니다.') })
    return () => controller.abort()
  }, [params.id, retry])
  return <main className="mx-auto min-h-screen-safe max-w-lg space-y-4 bg-white p-5"><h1 className="text-xl font-bold">주문 상세</h1>{error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error} <button type="button" onClick={() => setRetry(n => n + 1)} className="font-bold underline">다시 확인</button></p>}{result ? <><OrderReceipt result={result} />{result.order.inventory_state === 'reserved' && result.order.payment_method === 'bank' && <div className="rounded-xl bg-green-50 p-4 text-sm leading-relaxed">국민은행 233001-04-329449<br />최영진(영진상사)<br />입금액: {result.quote.total.toLocaleString()}원<br />입금 기한: {new Date(result.order.expires_at).toLocaleString('ko-KR')}</div>}{result.order.inventory_state === 'reserved' && result.order.payment_method === 'card' && <a href={`/cart?resume=${encodeURIComponent(params.id)}`} className="block rounded-xl bg-orange-600 p-3 text-center text-sm font-bold text-white">결제 이어가기</a>}</> : !error && <p role="status">주문을 불러오는 중입니다.</p>}<a href="/my-orders" className="block text-sm underline">내 주문 목록</a><a href="/shop" className="block text-sm underline">쇼핑 계속하기</a></main>
}

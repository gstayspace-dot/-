'use client'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { getCart, replaceCart, removePurchasedItems } from '@/lib/cart-store'
import { readOrderAccess, updateOrderAccess, finishAttempt, type OrderResult } from '@/lib/commerce/checkout'
import { OrderReceipt } from '@/app/components/commerce/OrderSummary'
const confirmations = new Map<string, Promise<{ ok: boolean; data: { error?: string } }>>()
function confirmOnce(orderId: string, paymentKey: string, amount: number, headers: Record<string, string>) {
  const key = JSON.stringify([orderId, paymentKey, amount, headers.Authorization ?? ''])
  const running = confirmations.get(key)
  if (running) return running
  const promise = fetch('/api/toss/confirm', { method: 'POST', headers, body: JSON.stringify({ orderId, paymentKey, amount }) }).then(async response => ({ ok: response.ok, data: await response.json() as { error?: string } }))
  confirmations.set(key, promise)
  void promise.finally(() => confirmations.delete(key)).catch(() => {})
  return promise
}
export default function SuccessClient() {
  const params = useSearchParams()
  const orderId = params.get('orderId') ?? '', paymentKey = params.get('paymentKey') ?? '', amount = Number(params.get('amount'))
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading'), [message, setMessage] = useState('결제 결과를 확인하고 있습니다.')
  const [result, setResult] = useState<OrderResult | null>(null), [retry, setRetry] = useState(0)
  useEffect(() => {
    let cancelled = false
    setStatus('loading')
    async function confirm() {
      try {
        if (!orderId || !paymentKey || !Number.isSafeInteger(amount) || amount <= 0) throw new Error('결제 확인에 필요한 정보가 부족합니다.')
        let saved = readOrderAccess(orderId)
        if (saved?.result && (saved.result.order.id !== orderId || saved.result.quote.total !== amount)) throw new Error('요청한 주문금액과 결제금액이 다릅니다. 주문 상세를 확인해 주세요.')
        if (saved?.accessToken) { saved = { ...saved, paymentKey }; updateOrderAccess(saved) }
        const headers: Record<string, string> = { 'Content-Type': 'application/json' }
        if (saved?.accessToken) headers.Authorization = 'Bearer ' + saved.accessToken
        const response = await confirmOnce(orderId, paymentKey, amount, headers)
        const data = response.data
        if (cancelled) return
        if (!response.ok) throw new Error(data.error ?? '결제 결과를 확인하지 못했습니다. 같은 결제로 다시 확인해 주세요.')
        if (saved) { finishAttempt(saved); removePurchasedItems(saved.snapshot) } else replaceCart(getCart().filter(item => item.commerceVersion === 2))
        setStatus('success'); setMessage('결제가 완료되었습니다.')
        if (saved?.accessToken) {
          try {
            const detailResponse = await fetch('/api/orders/' + orderId, { cache: 'no-store', headers: { Authorization: 'Bearer ' + saved.accessToken } })
            if (!detailResponse.ok) throw new Error()
            const detail = await detailResponse.json() as OrderResult
            if (!cancelled) setResult(detail)
          } catch { if (!cancelled) setMessage('결제는 완료되었습니다. 아래 주문 상세에서 내역을 다시 확인해 주세요.') }
        }
      } catch (error) { if (!cancelled) { setStatus('error'); setMessage(error instanceof Error ? error.message : '결제 결과를 확인하지 못했습니다.') } }
    }
    void confirm()
    return () => { cancelled = true }
  }, [orderId, paymentKey, amount, retry])
  return <div className="space-y-4"><div role={status === 'error' ? 'alert' : 'status'} className={'rounded-xl p-4 text-sm ' + (status === 'error' ? 'bg-red-50 text-red-700' : status === 'success' ? 'bg-green-50 text-green-800' : 'bg-orange-50 text-orange-800')}><h2 className="font-bold">{status === 'success' ? '결제 완료' : status === 'error' ? '결제 결과 확인이 필요합니다' : '결제 확인 중'}</h2><p className="mt-2">{message}</p></div>{result && <OrderReceipt result={result} />}{status === 'error' && <button type="button" onClick={() => setRetry(n => n + 1)} className="w-full rounded-xl bg-orange-600 p-3 text-sm font-bold text-white">같은 결제 다시 확인</button>}{orderId && <a href={'/order/' + encodeURIComponent(orderId)} className="block rounded-xl border p-3 text-center text-sm font-bold">주문 상세 보기</a>}<a href="/my-orders" className="block text-center text-sm underline">내 주문 목록</a><a href="/shop" className="block text-center text-sm underline">쇼핑 계속하기</a></div>
}

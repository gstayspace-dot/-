'use client'
import { useEffect, useState } from 'react'
import { recentOrders, type CheckoutAttempt } from '@/lib/commerce/checkout'
export default function RecentCommerceOrders() {
  const [orders, setOrders] = useState<CheckoutAttempt[]>([])
  useEffect(() => { setOrders(recentOrders()) }, [])
  if (!orders.length) return null
  return <section className="space-y-2 border-b border-gray-100 px-5 py-5"><h2 className="text-sm font-bold">이 브라우저에서 접수한 주문</h2><p className="text-xs text-gray-500">옵션·추가상품과 출고지별 배송비를 주문 상세에서 확인하세요.</p>{orders.map(a => <a key={a.result!.order.id} href={`/order/${a.result!.order.id}`} className="block rounded-xl border border-gray-200 p-3 text-xs"><span className="block font-bold">주문 {a.result!.order.id.slice(0, 8).toUpperCase()}</span><span className="mt-1 block">{a.result!.quote.total.toLocaleString()}원 · 상세 보기</span></a>)}</section>
}

'use client'
import { useEffect, useState } from 'react'
import { readAttempt, readOrderAccess } from '@/lib/commerce/checkout'
export default function FailRecovery({ orderId }: { orderId: string }) {
  const [resumeId, setResumeId] = useState('')
  useEffect(() => { const saved = orderId ? readOrderAccess(orderId) : readAttempt(); if (saved?.result && !saved.completed) setResumeId(saved.result.order.id) }, [orderId])
  return <div className="space-y-3"><a href={resumeId ? '/cart?resume=' + encodeURIComponent(resumeId) : '/cart'} className="block rounded-xl bg-orange-600 p-3 text-center text-sm font-bold text-white">{resumeId ? '같은 주문으로 다시 결제' : '장바구니로 돌아가기'}</a>{resumeId && <a href={'/order/' + encodeURIComponent(resumeId)} className="block text-center text-sm underline">주문 상세 보기</a>}<p className="text-xs leading-relaxed text-gray-500">선택한 상품과 옵션은 보관됩니다. 결제 상태가 불확실하다면 주문 상세를 먼저 확인해 주세요.</p></div>
}

'use client'
import { useEffect, useState } from 'react'
import LegacyCartPage from './LegacyCartPage'
import CommerceCart from '@/app/components/commerce/CommerceCart'
import type { CommerceConfig } from '@/lib/commerce/checkout'
export default function CartPage() {
  const [config, setConfig] = useState<CommerceConfig | null>(null), [error, setError] = useState(''), [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setError('')
    fetch('/api/commerce/config', { cache: 'no-store', signal: controller.signal }).then(async r => { if (!r.ok) throw new Error(); const data = await r.json(); if (!controller.signal.aborted) setConfig(data) }).catch(() => { if (!controller.signal.aborted) setError('주문 연결 상태를 확인하지 못했습니다. 장바구니는 보관되어 있습니다.') })
    return () => controller.abort()
  }, [retry])
  if (error) return <main className="mx-auto max-w-lg space-y-4 p-5"><p role="alert">{error}</p><button type="button" onClick={() => setRetry(n => n + 1)} className="rounded-xl bg-orange-600 p-3 text-white">다시 확인</button></main>
  if (!config) return <p role="status" className="p-5 text-center text-sm text-gray-500">장바구니를 불러오는 중입니다.</p>
  return config.enabled ? <CommerceCart config={config} /> : <LegacyCartPage />
}

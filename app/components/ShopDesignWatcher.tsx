'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import type { ShopDesign } from '@/lib/shop-design'
export default function ShopDesignWatcher({ design }: { design: ShopDesign }) {
  const router = useRouter()
  useEffect(() => {
    let stopped = false
    const controller = new AbortController()
    async function check() {
      if (document.visibilityState !== 'visible') return
      try {
        const response = await fetch('/api/shop-design', { cache: 'no-store', signal: controller.signal })
        if (!response.ok) return
        const value = await response.json()
        if (!stopped && (value.revision !== design.revision || value.mode !== design.mode)) router.refresh()
      } catch { /* Keep the current design on a temporary network failure. */ }
    }
    const timer = setInterval(() => void check(), 15000)
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    return () => { stopped = true; controller.abort();clearInterval(timer);window.removeEventListener('focus', check);document.removeEventListener('visibilitychange', check) }
  },[design.mode,design.revision,router])
  return null
}

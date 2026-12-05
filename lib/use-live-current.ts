'use client'
import { useEffect, useState } from 'react'
import type { LiveCurrent } from './live-overlay'

// No overlapping polls. A watchdog also blanks the graphic while fetch is stuck.
export function useLiveCurrent(paused = false) {
  const [current, setCurrent] = useState<LiveCurrent | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (paused) return
    let active = true, received = 0
    let timer: ReturnType<typeof setTimeout>
    let controller: AbortController | undefined
    async function poll() {
      controller = new AbortController()
      const timeout = setTimeout(() => controller?.abort(), 3500)
      try {
        const response = await fetch('/api/live/current', { cache: 'no-store', signal: controller.signal })
        const data = await response.json()
        if (!response.ok || typeof data.visible !== 'boolean' || !Number.isSafeInteger(data.revision)) throw new Error('방송 상태 연결 실패')
        if (active) { received = Date.now(); setCurrent(data); setError(data.error || '') }
      } catch {
        if (active) { setCurrent(null); setError('방송 연결 실패 · 그래픽 숨김') }
      } finally {
        clearTimeout(timeout)
        if (active) timer = setTimeout(() => void poll(), 2000)
      }
    }
    void poll()
    const watchdog = setInterval(() => {
      if (received && Date.now() - received > 6000) { setCurrent(null); setError('방송 응답 지연 · 그래픽 숨김') }
    }, 250)
    return () => { active = false; controller?.abort(); clearTimeout(timer); clearInterval(watchdog) }
  }, [paused])
  return { current, setCurrent, error }
}

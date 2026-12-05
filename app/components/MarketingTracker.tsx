'use client'
import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { marketingStart, marketingPreferences, sendMarketingRequest } from '@/lib/marketing/client'
export default function MarketingTracker() {
  const pathname = usePathname()
  const safe = pathname === '/' || pathname === '/shop' || pathname === '/cart' || pathname?.startsWith('/product/')
  const [enabled, setEnabled] = useState(false)
  const [open, setOpen] = useState(false)
  const [allowed, setAllowed] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!safe) return
    let active = true
    void marketingStart().then(on => { if (active) { setEnabled(on && marketingPreferences.externalEnabled); setAllowed(marketingPreferences.allowed); setOpen(on && !marketingPreferences.known) } })
    return () => { active = false }
  }, [safe, pathname])
  async function choose(value: boolean) {
    setBusy(true)
    try {
      const response = await sendMarketingRequest('events', { type: 'consent', allowed: value }, false, 3000)
      if (!response.ok) return
      marketingPreferences.allowed = value; marketingPreferences.known = true
      setAllowed(value); setOpen(false)
    } catch { /* The shopper can keep using the store when tracking is unavailable. */ } finally { setBusy(false) }
  }
  if (!safe || !enabled) return null
  return <>
    {allowed && <iframe id="living-marketing-pixel" title="마케팅 분석" src="/marketing/pixel" sandbox="allow-scripts" referrerPolicy="no-referrer" className="hidden" />}
    {open ? <aside aria-label="분석 설정" className="fixed bottom-5 right-4 left-4 sm:left-auto sm:w-80 z-50 rounded-2xl bg-white border border-gray-200 shadow-lg p-4 text-sm text-gray-700">
      <p className="font-bold mb-2">마케팅 분석 설정</p>
      <p className="text-xs leading-relaxed">영상별 유입은 익명으로 집계합니다. 허용하면 고객 입력정보 없이 Google·TikTok에 이용 이벤트를 전송합니다.</p>
      <a href="/policy/privacy" className="text-xs underline">개인정보 처리방침</a>
      <div className="flex gap-2 mt-3"><button disabled={busy} onClick={() => void choose(false)} className="flex-1 rounded-lg border py-2">외부 전송 안 함</button><button disabled={busy} onClick={() => void choose(true)} className="flex-1 rounded-lg bg-gray-900 text-white py-2">허용</button></div>
    </aside> : <button onClick={() => setOpen(true)} className="fixed bottom-[6.5rem] right-3 z-40 text-[10px] text-gray-500 bg-white/95 border rounded-full px-2 py-1">분석 설정</button>}
  </>
}

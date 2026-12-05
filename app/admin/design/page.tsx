'use client'
import { useCallback, useEffect, useState } from 'react'
import { type DesignMode, type ShopDesign } from '@/lib/shop-design'
export default function DesignSettings() {
  const [config,setConfig] = useState<ShopDesign | null>(null), [mode,setMode] = useState<DesignMode>('normal')
  const [busy,setBusy] = useState(false), [error,setError] = useState(''), [message,setMessage] = useState('')
  const [screen,setScreen] = useState('cover')
  const load = useCallback(async () => {
    setError('')
    try { const res = await fetch('/api/admin/shop-design',{cache:'no-store'}); const data = await res.json(); if(!res.ok) throw Error(data.error); setConfig(data);setMode(data.mode) }
    catch(e) { setError(e instanceof Error ? e.message : '설정을 불러오지 못했습니다.') }
  },[])
  useEffect(() => { void load() },[load])
  async function apply(next: DesignMode) {
    if (!config || busy) return
    setBusy(true);setError('');setMessage('')
    try {
      const res = await fetch('/api/admin/shop-design',{method:'POST',headers:{'Content-Type':'application/json','X-Living-Settings':'1'},body:JSON.stringify({mode:next,revision:config.revision})})
      const data=await res.json();if(!res.ok)throw Error(data.error)
      setConfig(data);setMode(data.mode);setMessage(next==='private'?'프라이빗 폐쇄몰을 적용했습니다.':'기존 일반 쇼핑몰 디자인으로 복구했습니다.')
    } catch(e) { setError(e instanceof Error ? e.message : '저장하지 못했습니다.') } finally {setBusy(false)}
  }
  return <main className="min-h-screen bg-neutral-100 text-neutral-900 p-4 sm:p-8"><div className="mx-auto max-w-6xl"><a href="/admin/products" className="text-sm underline">← 상품 관리</a><h1 className="text-2xl font-bold mt-5">쇼핑몰 디자인 설정</h1><p className="text-sm text-neutral-600 mt-3">표지 · 입장 화면 · 메인 디자인을 함께 전환합니다. 상품과 주문 정보는 그대로 유지됩니다.</p>
    <div className="bg-white rounded-2xl p-5 mt-6 border"><p className="font-bold">현재 적용: {config ? config.mode==='private'?'프라이빗 폐쇄몰':'일반 쇼핑몰':'불러오는 중'}</p><fieldset disabled={busy} className="flex flex-wrap gap-5 mt-5"><legend className="mb-3 font-semibold">디자인 모드</legend>{(['normal','private'] as const).map(value=><label key={value} className="flex items-center gap-2 p-4 border rounded-xl cursor-pointer"><input type="radio" name="mode" value={value} checked={mode===value} onChange={()=>setMode(value)}/>{value==='normal'?'일반 쇼핑몰':'프라이빗 폐쇄몰'}</label>)}</fieldset><p className="text-sm text-neutral-500 mt-4">프라이빗 모드: 한시적 오픈 안내와 입장 버튼을 제공합니다. 별도 인증이나 자동 종료 일정은 적용하지 않습니다.</p>
    <div className="flex flex-wrap gap-3 mt-6"><button disabled={busy||!config} onClick={()=>void apply(mode)} className="bg-neutral-900 text-white rounded-lg px-5 py-3 font-bold disabled:opacity-40">{busy?'적용 중…':'변경사항 적용'}</button><button disabled={busy||!config} onClick={()=>void apply('normal')} className="border rounded-lg px-5 py-3 disabled:opacity-40">기존 디자인으로 복구</button><a href="/" target="_blank" rel="noreferrer" className="px-5 py-3 underline">실제 홈페이지 열기</a></div>
    {error&&<div role="alert" className="mt-4 text-red-700">{error}<button onClick={()=>void load()} className="ml-3 underline">다시 불러오기</button></div>}{message&&<p role="status" className="mt-4 text-green-700">{message}</p>}</div>
    <section className="mt-6"><div className="flex flex-wrap justify-between items-center gap-4"><h2 className="font-bold text-lg">미리보기 · 실제 설정에 영향 없음</h2><select aria-label="미리보기 화면" value={screen} onChange={e=>setScreen(e.target.value)} className="border rounded p-2"><option value="cover">9:16 표지</option><option value="entry">9:16 입장 화면</option><option value="home">입장 후 메인</option></select><a target="_blank" rel="noreferrer" href={`/admin/design/preview?mode=${mode}&screen=${screen}`} className="underline">새 창에서 보기</a></div><iframe key={`${mode}-${screen}`} title="쇼핑몰 디자인 미리보기" src={`/admin/design/preview?mode=${mode}&screen=${screen}`} className={`mt-4 mx-auto border rounded-xl bg-white ${screen==='home'?'w-full h-[850px]':'w-full max-w-[450px] aspect-[9/16]'}`}/></section>
  </div></main>
}

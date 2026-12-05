'use client'
import VisitSources from './VisitSources'
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react'

type Row = { id: string | null; title: string; code: string | null; videoUrl?: string | null; productId: string | null; productName?: string | null; managerId?: string | null; managerName?: string | null; active: boolean; visitors: number; visits: number; carts: number; checkouts: number; purchases: number; revenue: number; cancellations: number; reviews: number }
type Manager = { id: string; name: string; protected?: boolean }
type ManagerReport = { key: string; id: string | null; name: string; videoCount: number; visitors: number; visits: number; purchases: number; revenue: number }
type ProductChoice = { id: string; name: string; livePrice: number }
const MANAGER_DEFAULT_KEY = 'living_marketing_manager_default'
const day = (date: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(date)

export default function MarketingPage() {
  const [uiReady, setUiReady] = useState(false)
  const [rows, setRows] = useState<Row[]>([])
  const [managers, setManagers] = useState<Manager[]>([]), [managerRows, setManagerRows] = useState<ManagerReport[]>([])
  const [managersEnabled, setManagersEnabled] = useState(false)
  const [managerSetupRequired, setManagerSetupRequired] = useState(false)
  const [profileManagerId, setProfileManagerId] = useState('')
  const [managerPin, setManagerPin] = useState(''), [targetPin, setTargetPin] = useState(''), [profilePin, setProfilePin] = useState('')
  const [originalManagerId, setOriginalManagerId] = useState('')
  const [managerActionPin, setManagerActionPin] = useState(''), [managerNewPin, setManagerNewPin] = useState('')
  const [pinManagerId, setPinManagerId] = useState(''), [pinCurrent, setPinCurrent] = useState(''), [pinNew, setPinNew] = useState('')
  const [rowPins, setRowPins] = useState<Record<string,string>>({})
  const [managerId, setManagerId] = useState(''), [managerFilter, setManagerFilter] = useState('all')
  const [defaultManagerId, setDefaultManagerId] = useState('')
  const [managerDraft, setManagerDraft] = useState(''), [managerEditingId, setManagerEditingId] = useState<string | null>(null)
  const [delivery, setDelivery] = useState({ pending: 0, sending: 0, failed: 0, exhausted: 0, sent: 0 })
  const [externalEnabled, setExternalEnabled] = useState(false)
  const [from, setFrom] = useState(() => day(new Date(Date.now() - 29 * 86400000)))
  const [to, setTo] = useState(() => day(new Date()))
  const [videoUrl, setVideoUrl] = useState(''), [title, setTitle] = useState('')
  const [target, setTarget] = useState<'all' | 'product'>('all')
  const [productId, setProductId] = useState(''), [productQuery, setProductQuery] = useState('')
  const [choices, setChoices] = useState<ProductChoice[]>([]), [searching, setSearching] = useState(false), [searchError, setSearchError] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [lastLink, setLastLink] = useState(''), [origin, setOrigin] = useState('')
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)
  useEffect(() => { setOrigin(location.origin); setUiReady(true); try { setDefaultManagerId(localStorage.getItem(MANAGER_DEFAULT_KEY) || '') } catch { /* Browser storage may be disabled. */ } }, [])
  useEffect(() => {
    if (!editingId && !managerId && managers.some(manager=>manager.id===defaultManagerId)) setManagerId(defaultManagerId)
  }, [defaultManagerId, editingId, managerId, managers])
  const load = useCallback(async () => {
    setError('')
    try {
      const start = new Date(from + 'T00:00:00+09:00'), end = new Date(new Date(to + 'T00:00:00+09:00').getTime() + 86400000)
      const response = await fetch('/api/admin/marketing?from=' + encodeURIComponent(start.toISOString()) + '&to=' + encodeURIComponent(end.toISOString()), { cache: 'no-store' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error)
      setRows(data.rows); setManagersEnabled(data.managersEnabled === true); setManagerSetupRequired(data.managersEnabled === false); setManagers(data.managers || []); setManagerRows(data.managerRows || []); setExternalEnabled(data.externalEnabled === true); if (data.delivery) setDelivery(data.delivery)
    } catch (e) { setError(e instanceof Error ? e.message : '통계 조회 실패') }
  }, [from, to])
  useEffect(() => { void load() }, [load])
  useEffect(() => {
    setChoices([]); setSearchError(''); setSearching(false)
    if (target !== 'product' || productId || productQuery.trim().length < 2) return
    setSearching(true)
    const controller = new AbortController()
    let active = true
    const timer = setTimeout(() => {
      setSearching(true)
      void fetch('/api/catalog?q=' + encodeURIComponent(productQuery.trim()), { cache: 'no-store', signal: controller.signal })
        .then(async response => { const data = await response.json(); if (!response.ok) throw new Error('상품을 불러오지 못했습니다.'); if (active) setChoices((data.products || []).slice(0,5)) })
        .catch(() => { if (active) setSearchError('상품 검색에 실패했습니다. 다시 입력해주세요.') })
        .finally(() => { if (active) setSearching(false) })
    }, 300)
    return () => { active = false; clearTimeout(timer); controller.abort() }
  }, [target, productQuery, productId])
  function resetForm() {
    setManagerPin(''); setTargetPin(''); setOriginalManagerId('')
    setEditingId(null); setManagerId(managers.some(manager=>manager.id===defaultManagerId) ? defaultManagerId : ''); setVideoUrl(''); setTitle(''); setTarget('all'); setProductId(''); setProductQuery(''); setChoices([])
  }
  async function save(event: FormEvent) {
    event.preventDefault(); setError(''); setNotice(''); setLastLink('')
    if (target === 'product' && !productId) { setError('검색 결과에서 연결할 상품을 선택해주세요.'); return }
    setBusy(true)
    try {
      const response = await fetch('/api/admin/marketing', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: editingId ? 'update' : 'create', ...(editingId ? { id: editingId } : {}), videoUrl, title, managerPin, targetPin, ...(managersEnabled ? { managerId: managerId || null } : {}), productId: target === 'product' ? productId : null }) })
      const data = await response.json(); if (!response.ok) throw new Error(data.error)
      setLastLink(data.link); setNotice(editingId ? '수정했습니다. 기존 추적 링크와 통계는 유지됩니다.' : '추적 링크를 만들었습니다. 아래 링크를 복사해 사용하세요.'); resetForm(); await load()
    } catch (e) { setError(e instanceof Error ? e.message : '저장 실패') } finally { setBusy(false) }
  }
  function edit(row: Row) {
    if (row.code?.startsWith('manager-')) { setError('담당자 전체상품 링크는 담당자와 도착 화면을 변경할 수 없습니다. 다른 담당자는 별도 링크를 발급해주세요.'); return }
    setOriginalManagerId(row.managerId || ''); setManagerPin(''); setTargetPin('')
    setEditingId(row.id); setManagerId(row.managerId || ''); setVideoUrl(row.videoUrl || ''); setTitle(row.title)
    setTarget(row.productId ? 'product' : 'all'); setProductId(row.productId || ''); setProductQuery(row.productName || '')
    setLastLink(''); setError(''); setNotice(''); formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  async function copy(path: string) { try { await navigator.clipboard.writeText(location.origin + path); setNotice('추적 링크를 복사했습니다.') } catch { setNotice(location.origin + path) } }
  async function toggle(row: Row) {
    setBusy(true)
    try { const response = await fetch('/api/admin/marketing', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'toggle', id: row.id, active: !row.active, managerPin: rowPins[row.id || ''] || '' }) }); const data = await response.json(); if (!response.ok) throw new Error(data.error || '링크 상태 변경 실패'); setRowPins(old=>({...old,[row.id || '']:''})); await load() }
    catch(e) { setError(e instanceof Error ? e.message : '변경 실패') } finally { setBusy(false) }
  }
  async function dispatch() {
    setBusy(true); setError('')
    try { const response = await fetch('/api/marketing/dispatch', { method: 'POST' }); const data = await response.json(); if (!response.ok) throw new Error(data.error); setNotice('전송 완료 ' + data.sent + '건 · 재시도 대기 ' + data.failed + '건 · 설정 대기 ' + data.deferred + '건'); await load() }
    catch(e) { setError(e instanceof Error ? e.message : '전송 실패') } finally { setBusy(false) }
  }
  async function saveManager(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('')
    try {
      const response = await fetch('/api/admin/marketing', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: managerEditingId ? 'manager_rename' : 'manager_create', ...(managerEditingId ? { id: managerEditingId } : {}), name: managerDraft, managerPin: managerActionPin, newPin: managerNewPin }) })
      const data = await response.json(); if (!response.ok) throw new Error(data.error)
      if (!managerEditingId && !editingId && !managerId) setManagerId(data.manager.id)
      setManagerDraft(''); setManagerEditingId(null); setNotice('담당자를 저장했습니다.'); await load()
      setManagerActionPin(''); setManagerNewPin('')
    } catch (e) { setError(e instanceof Error ? e.message : '담당자 저장 실패') } finally { setBusy(false) }
  }
  function rememberManager() {
    try { localStorage.setItem(MANAGER_DEFAULT_KEY, managerId); setDefaultManagerId(managerId); setNotice('이 브라우저의 기본 담당자를 저장했습니다.') }
    catch { setError('브라우저 저장이 차단되어 기본 담당자를 저장하지 못했습니다.') }
  }
  function forgetManager() {
    try { localStorage.removeItem(MANAGER_DEFAULT_KEY); setDefaultManagerId(''); setNotice('이 브라우저의 기본 담당자를 해제했습니다.') }
    catch { setError('브라우저 저장 설정을 확인해주세요.') }
  }
  function changeManagerFilter(key: string) { setManagerFilter(key); setLastLink(''); setNotice('') }
  async function savePin(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('')
    try {
      const protectedManager = managers.find(manager=>manager.id===pinManagerId)?.protected
      const response = await fetch('/api/admin/marketing', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({action:protectedManager?'manager_pin_change':'manager_set_pin',id:pinManagerId,managerPin:pinCurrent,newPin:pinNew}) })
      const data=await response.json(); if(!response.ok) throw new Error(data.error)
      setPinCurrent('');setPinNew('');setNotice('담당자 비밀번호를 저장했습니다. 전체관리자도 이 비밀번호 없이 변경할 수 없습니다.');await load()
    } catch(error){setError(error instanceof Error?error.message:'비밀번호 저장 실패')}finally{setBusy(false)}
  }
  async function managerProfile(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice(''); setLastLink('')
    try {
      const response = await fetch('/api/admin/marketing', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'manager_profile', managerId: profileManagerId, managerPin: profilePin }) })
      const data = await response.json(); if (!response.ok) throw new Error(data.error)
      setLastLink(data.link); setNotice('담당자 전체상품 링크입니다. 채널의 전체상품 링크에 사용하면 이 담당자로 방문과 구매를 집계합니다.'); await load()
      setProfilePin('')
    } catch (e) { setError(e instanceof Error ? e.message : '링크 발급 실패') } finally { setBusy(false) }
  }
  const visibleRows = rows.filter(row => managerFilter === 'all' || (managerFilter === 'unknown' ? !row.id : managerFilter === 'unassigned' ? !!row.id && !row.managerId : row.managerId === managerFilter))
  const selectedReport = managerRows.find(row => row.key === managerFilter)
  const scopeName = managerFilter === 'all' ? '전체 합계 (영상 미확인 포함)' : selectedReport?.name || '선택한 담당자'
  return <main className="min-h-screen bg-gray-50 text-gray-900">
    <nav className="bg-white border-b px-4 sm:px-6 py-4 flex flex-wrap gap-4 items-center"><h1 className="font-black text-lg">영상 마케팅</h1>{<><a href="/admin/products" className="text-sm text-gray-600">상품 관리</a><a href="/admin/orders" className="text-sm text-gray-600">주문 관리</a></>}</nav>
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-5">
      <div><h2 className="font-bold text-lg">영상 주소 하나로, 쇼핑몰 전체 구매를 추적하세요.</h2><p className="mt-1 text-sm text-gray-600">영상의 추적 링크로 들어온 고객이 어떤 상품을 사든 30일 이내 같은 브라우저에서 생성된 주문의 결제를 집계합니다.</p></div>
      {managerSetupRequired && <p role="status" className="border border-amber-200 bg-amber-50 rounded-xl p-4 text-sm">담당자 통계 설정이 아직 적용되지 않았습니다. 현재 공통 프로필 링크의 방문과 구매는 담당자 없이 ‘영상 미확인’으로 집계됩니다.</p>}
      {managersEnabled && <section aria-labelledby="manager-management" className="bg-white border rounded-2xl p-4 sm:p-5 space-y-3">
        <h2 id="manager-management" className="font-bold">담당자 관리</h2>
        <p className="text-xs text-gray-500">계정 추가 없이 담당자 이름으로 영상을 구분합니다. 같은 관리자를 사용하는 모든 사람이 전체 통계를 볼 수 있습니다.</p>
        <form onSubmit={saveManager} className="flex flex-wrap items-end gap-2">
          <label className="text-sm flex-1 min-w-0">담당자 이름<input required maxLength={40} disabled={busy||!uiReady} value={managerDraft} onChange={e=>setManagerDraft(e.target.value)} placeholder="사용할 담당자 이름 또는 별명" className="block border rounded-lg p-2 w-full mt-1" /></label>
          <label className="text-sm">{managerEditingId?'현재 비밀번호':'담당자 비밀번호 4자리'}<input aria-label="담당자 등록 또는 이름변경 비밀번호" type="password" inputMode="numeric" autoComplete="off" pattern="[0-9]{4}" maxLength={4} required={!managerEditingId || managers.find(manager=>manager.id===managerEditingId)?.protected} value={managerEditingId?managerActionPin:managerNewPin} onChange={e=>managerEditingId?setManagerActionPin(e.target.value.replace(/\D/g,'')):setManagerNewPin(e.target.value.replace(/\D/g,''))} className="block border rounded-lg p-2 mt-1 w-40" /></label>
          <button disabled={busy||!uiReady} className="border rounded-lg px-3 py-2 text-sm disabled:opacity-50">{managerEditingId ? '담당자 이름 저장' : '담당자 추가'}</button>
          {managerEditingId && <button type="button" disabled={busy} onClick={()=>{setManagerEditingId(null);setManagerDraft('')}} className="text-sm underline p-2">이름 변경 취소</button>}
        </form>
        <ul className="flex flex-wrap gap-2">{managers.map(manager=><li key={manager.id} className="border rounded-lg px-3 py-2 text-sm flex items-center gap-2"><span>{manager.name}</span><button type="button" disabled={busy} aria-label={manager.name+' 이름 변경'} onClick={()=>{setManagerEditingId(manager.id);setManagerDraft(manager.name)}} className="text-xs text-gray-500 underline">이름 변경</button></li>)}</ul>
        {!managers.length && <p className="text-xs text-gray-500">먼저 담당자를 추가한 뒤 영상에서 선택해주세요. 기존 영상은 담당자 미지정으로 보존됩니다.</p>}
        <p className="text-xs text-gray-500">보호된 담당자의 영상 수정·중지와 비밀번호 변경은 기존 4자리 비밀번호가 필요합니다. 전체관리자용 우회·초기화 기능은 제공하지 않습니다.</p>
        <form onSubmit={savePin} className="border-t pt-3 flex flex-wrap items-end gap-2">
          <label className="text-sm">비밀번호 설정·변경 담당자<select aria-label="비밀번호 설정 담당자" required value={pinManagerId} onChange={e=>{setPinManagerId(e.target.value);setPinCurrent('');setPinNew('')}} className="block border rounded-lg p-2 mt-1"><option value="">담당자 선택</option>{managers.map(manager=><option key={manager.id} value={manager.id}>{manager.name}{manager.protected?' · 보호됨':' · 미설정'}</option>)}</select></label>
          {managers.find(manager=>manager.id===pinManagerId)?.protected && <label className="text-sm">현재 비밀번호<input aria-label="담당자 현재 비밀번호" type="password" inputMode="numeric" autoComplete="off" required pattern="[0-9]{4}" maxLength={4} value={pinCurrent} onChange={e=>setPinCurrent(e.target.value.replace(/\D/g,''))} className="block border rounded-lg p-2 mt-1 w-32" /></label>}
          <label className="text-sm">새 비밀번호 4자리<input aria-label="담당자 새 비밀번호" type="password" inputMode="numeric" autoComplete="off" required pattern="[0-9]{4}" maxLength={4} value={pinNew} onChange={e=>setPinNew(e.target.value.replace(/\D/g,''))} className="block border rounded-lg p-2 mt-1 w-32" /></label><button disabled={busy||!uiReady} className="border rounded-lg p-2 text-sm">비밀번호 저장</button>
        </form>
        <form onSubmit={managerProfile} className="border-t pt-3 space-y-2">
          <h3 className="font-semibold text-sm">담당자 전체상품 링크</h3>
          <p className="text-xs text-gray-500">전체상품을 둘러본 뒤 어떤 상품을 구매해도 선택한 담당자의 통계에 집계합니다. 영상별 링크는 그대로 유지됩니다.</p>
          {managers.find(manager=>manager.id===profileManagerId)?.protected && <label className="block text-sm">담당자 비밀번호<input aria-label="전체상품 링크 담당자 비밀번호" type="password" inputMode="numeric" autoComplete="off" required pattern="[0-9]{4}" maxLength={4} value={profilePin} onChange={e=>setProfilePin(e.target.value.replace(/\D/g,''))} className="block border rounded-lg p-2 mt-1 w-40" /></label>}
          <div className="flex flex-wrap gap-2"><select aria-label="전체상품 링크 담당자" required disabled={busy||!uiReady} value={profileManagerId} onChange={e=>setProfileManagerId(e.target.value)} className="border rounded-lg p-2 text-sm"><option value="">담당자를 선택하세요</option>{managers.map(manager=><option key={manager.id} value={manager.id}>{manager.name}</option>)}</select><button disabled={busy||!uiReady||!profileManagerId} className="border rounded-lg px-3 py-2 text-sm disabled:opacity-50">담당자 전체상품 링크 발급</button></div>
        </form>
      </section>}
      <form ref={formRef} onSubmit={save} className="bg-white border rounded-2xl p-4 sm:p-5 space-y-4 scroll-mt-4">
        <div className="flex justify-between items-center gap-3"><h2 className="font-bold">{editingId ? '영상 설정 수정' : '1. 영상 주소 붙여넣기'}</h2>{editingId && <button type="button" disabled={busy} onClick={resetForm} className="text-sm underline">수정 취소</button>}</div>
        {managersEnabled && <><label className="block text-sm">영상 담당자<select aria-label="영상 담당자" required={!editingId} disabled={busy||!uiReady} value={managerId} onChange={e=>setManagerId(e.target.value)} className="block border rounded-lg p-2 w-full mt-1"><option value="">{editingId ? '담당자 미지정' : '담당자를 선택하세요'}</option>{managers.map(manager=><option key={manager.id} value={manager.id}>{manager.name}</option>)}</select></label>
        <div className="flex flex-wrap items-center gap-3 text-xs"><button type="button" disabled={!managerId||busy||!uiReady} onClick={rememberManager} className="border rounded-lg p-2 disabled:opacity-50">이 브라우저 기본 담당자로 저장</button>{defaultManagerId && <><span>기본 담당자: {managers.find(manager=>manager.id===defaultManagerId)?.name || '확인 중'}</span><button type="button" onClick={forgetManager} className="underline">기본 담당자 해제</button></>}</div>
        <p className="text-xs text-gray-500">기본 담당자는 이 브라우저에만 저장됩니다. 같은 브라우저를 함께 쓰면 등록 전에 영상 담당자를 확인해주세요.</p>
        {editingId && <p className="text-xs text-amber-800 bg-amber-50 rounded-lg p-3">담당자를 변경하면 이 영상의 과거 실적도 새 담당자 그룹으로 이동합니다. 기존 추적 링크와 주문·결제 기록은 유지됩니다.</p>}
        </>}<label className="block text-sm">영상 주소 (틱톡·유튜브)<input type="url" disabled={busy||!uiReady} required={!editingId} maxLength={2048} value={videoUrl} onChange={e=>setVideoUrl(e.target.value)} className="block border rounded-lg p-3 w-full mt-1" placeholder="틱톡·유튜브에서 공유 → 링크 복사 후 붙여넣으세요" /></label>
        <label className="block text-sm">영상 이름 (선택)<input disabled={busy||!uiReady} maxLength={120} value={title} onChange={e=>setTitle(e.target.value)} className="block border rounded-lg p-2 w-full mt-1" placeholder="예: 냄비 사용법 1편 · 비워두면 자동으로 이름을 붙입니다" /></label>
        {managers.find(manager=>manager.id===(editingId?originalManagerId:managerId))?.protected && <label className="block text-sm">{editingId?'현재 담당자':'선택한 담당자'} 비밀번호<input aria-label="영상 담당자 비밀번호" type="password" inputMode="numeric" autoComplete="off" required pattern="[0-9]{4}" maxLength={4} value={managerPin} onChange={e=>setManagerPin(e.target.value.replace(/\D/g,''))} className="block border rounded-lg p-2 mt-1 w-40" /></label>}
        {editingId && managerId!==originalManagerId && managers.find(manager=>manager.id===managerId)?.protected && <label className="block text-sm">새 담당자 비밀번호<input aria-label="새 영상 담당자 비밀번호" type="password" inputMode="numeric" autoComplete="off" required pattern="[0-9]{4}" maxLength={4} value={targetPin} onChange={e=>setTargetPin(e.target.value.replace(/\D/g,''))} className="block border rounded-lg p-2 mt-1 w-40" /></label>}
        <fieldset className="border rounded-xl p-3 space-y-2"><legend className="text-sm font-semibold px-1">2. 고객에게 처음 보여줄 화면</legend>
          <label className="flex items-center gap-2 text-sm"><input type="radio" disabled={busy||!uiReady} name="landing" value="all" checked={target==='all'} onChange={()=>setTarget('all')} />전체 상품 보기 (기본)</label>
          <label className="flex items-center gap-2 text-sm"><input type="radio" name="landing" value="product" checked={target==='product'} onChange={()=>setTarget('product')} />특정 상품으로 바로 연결 (선택)</label>
          <p className="text-xs text-gray-500">도착 화면만 정합니다. 어느 쪽을 선택해도 모든 상품의 구매가 집계됩니다.</p>
          {target==='product' && <div className="pt-2"><label className="block text-sm">연결할 상품 검색<input aria-label="연결할 상품 검색" value={productQuery} onChange={e=>{setProductQuery(e.target.value);setProductId('')}} className="block border rounded-lg p-2 w-full mt-1" placeholder="상품 이름을 두 글자 이상 입력하세요" /></label>
            {productId && <p className="mt-2 text-xs text-green-700">선택한 상품: {productQuery}</p>}
            {searching && <p role="status" className="mt-2 text-xs text-gray-500">상품 검색 중...</p>}
            {searchError && <p role="alert" className="mt-2 text-xs text-red-600">{searchError}</p>}
            {!!choices.length && <ul className="border rounded-lg mt-2 divide-y">{choices.map(p=><li key={p.id}><button type="button" onClick={()=>{setProductId(p.id);setProductQuery(p.name);setChoices([])}} className="w-full text-left p-3 hover:bg-gray-50 text-sm"><span className="block">{p.name}</span><span className="text-xs text-gray-500">{Number(p.livePrice).toLocaleString()}원 · 이 상품 선택</span></button></li>)}</ul>}
            {!searching && !productId && productQuery.trim().length>=2 && !choices.length && !searchError && <p className="mt-2 text-xs text-gray-500">일치하는 상품이 없습니다.</p>}
          </div>}
        </fieldset>
        <button disabled={busy||!uiReady} className="bg-gray-900 text-white rounded-lg px-5 py-3 font-semibold disabled:opacity-50">{!uiReady ? '등록 화면 준비 중...' : busy ? '저장 중...' : editingId ? '수정 저장' : '3. 추적 링크 만들기'}</button>
        <p className="text-xs text-gray-500">고객이 발급된 추적 링크로 접속해야 영상별로 구분됩니다. 공통 프로필 링크로 들어온 방문은 ‘영상 미확인’으로 기록합니다.</p>
      </form>
      {error && <p role="alert" className="p-3 bg-red-50 text-red-700 rounded-xl">{error}</p>}
      {notice && <p role="status" className="p-3 bg-green-50 text-green-800 rounded-xl break-all">{notice}</p>}
      {lastLink && <section className="bg-white border-2 border-green-200 rounded-2xl p-4 space-y-3"><h2 className="font-bold">사용할 추적 링크</h2><input aria-label="생성된 추적 링크" readOnly value={origin+lastLink} className="border rounded-lg p-2 w-full text-sm" /><div className="flex gap-3 items-center"><button onClick={()=>void copy(lastLink)} className="bg-gray-900 text-white rounded-lg px-4 py-2 text-sm">추적 링크 복사</button><a href={lastLink} target="_blank" rel="noopener noreferrer" className="text-sm underline">연결 화면 확인</a></div></section>}
      <div className="bg-white border rounded-2xl p-4 flex flex-wrap items-center gap-3 text-sm">
        {managersEnabled && <label>담당자별 조회 <select aria-label="담당자별 조회" value={managerFilter} onChange={e=>changeManagerFilter(e.target.value)} className="border rounded p-2"><option value="all">전체 (영상 미확인 포함)</option>{managers.map(manager=><option key={manager.id} value={manager.id}>{manager.name}</option>)}<option value="unassigned">담당자 미지정</option><option value="unknown">영상 미확인</option></select></label>}
        <label>시작일 <input aria-label="시작일" type="date" value={from} onChange={e=>setFrom(e.target.value)} className="border rounded p-2" /></label><label>종료일 <input aria-label="종료일" type="date" value={to} onChange={e=>setTo(e.target.value)} className="border rounded p-2" /></label><button onClick={()=>void load()} className="border rounded-lg p-2">새로고침</button>{<button onClick={()=>void copy('/s/profile')} className="border rounded-lg p-2">공통 프로필 링크 복사</button>}
      </div>
      <VisitSources from={from} to={to}/>
      {managersEnabled && <><section aria-label="담당자별 실적" className="bg-white border rounded-2xl overflow-hidden">
        <div className="p-4 border-b"><h2 className="font-bold">담당자별 실적</h2><p className="text-xs text-gray-500 mt-1">담당자 미지정과 영상 미확인은 별도로 집계합니다. 방문자는 담당자 안에서 중복을 제거하므로 담당자별 방문자 합과 전체 방문자는 다를 수 있습니다.</p></div>
        <div className="overflow-x-auto"><table className="w-full min-w-[600px] text-sm"><thead className="bg-gray-100 text-gray-600"><tr>{['담당자','영상·링크 수','방문자','구매 수','결제 매출','조회'].map(h=><th key={h} className="p-3 text-left">{h}</th>)}</tr></thead><tbody>{managerRows.filter(row=>row.key!=='all').map(row=><tr key={row.key} className={'border-t '+(managerFilter===row.key?'bg-blue-50':'')}><td className="p-3 font-semibold">{row.name}</td><td className="p-3">{Number(row.videoCount).toLocaleString()}</td><td className="p-3">{Number(row.visitors).toLocaleString()}</td><td className="p-3">{Number(row.purchases).toLocaleString()}건</td><td className="p-3 font-semibold">{Number(row.revenue).toLocaleString()}원</td><td className="p-3"><button aria-label={row.name+' 영상 보기'} aria-pressed={managerFilter===row.key} onClick={()=>changeManagerFilter(row.key)} className="underline whitespace-nowrap">영상 보기</button></td></tr>)}</tbody></table></div>
      </section>
      <section aria-label="선택 범위 통계" className="space-y-3"><h2 className="font-bold">{scopeName}</h2><div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{[['영상·링크 수',selectedReport?.videoCount,'개'],['방문자',selectedReport?.visitors,'명'],['구매 수',selectedReport?.purchases,'건'],['결제 매출',selectedReport?.revenue,'원']].map(([label,value,unit])=><div key={String(label)} className="bg-white border rounded-2xl p-4"><p className="text-xs text-gray-500">{label}</p><p className="text-xl font-black mt-1">{Number(value||0).toLocaleString()}{unit}</p></div>)}</div></section></>}
      <p className="text-xs text-gray-500 sm:hidden">표를 좌우로 밀면 나머지 지표와 링크를 확인할 수 있습니다.</p>
      <div className="bg-white border rounded-2xl overflow-x-auto"><table className="w-full min-w-[1200px] text-sm whitespace-nowrap"><thead className="bg-gray-100 text-gray-600"><tr>{['영상 / 도착 화면','방문자','방문','장바구니','주문서 진입','구매','결제 매출','취소','환불 확인','관리'].map(h=><th key={h} className="p-3 text-left">{h}</th>)}</tr></thead><tbody>{visibleRows.map(row=><tr key={row.id||'unknown'} className="border-t"><td className="p-3 min-w-[240px] max-w-80 whitespace-normal break-words"><p className="font-semibold">{row.title}</p>{row.id && <>{managersEnabled && <p className="text-xs font-semibold text-blue-800 mt-1">담당자: {row.managerName || '미지정'}</p>}<p className="text-xs text-gray-500 mt-1">도착 화면: {row.productId ? row.productName || '선택 상품' : '전체 상품'}</p>{row.videoUrl && <a href={row.videoUrl} target="_blank" rel="noopener noreferrer" className="text-xs underline text-gray-500">원본 영상 열기</a>}</>}</td>{[row.visitors,row.visits,row.carts,row.checkouts,row.purchases].map((v,i)=><td key={i} className="p-3">{Number(v).toLocaleString()}</td>)}<td className="p-3 font-semibold">{Number(row.revenue).toLocaleString()}원</td><td className="p-3">{row.cancellations}</td><td className="p-3">{row.reviews}</td><td className="p-3">{row.code && <div className="flex flex-wrap gap-2"><button onClick={()=>void copy('/s/'+row.code)} className="underline">링크 복사</button><button disabled={busy} onClick={()=>edit(row)} className="underline">수정</button><button disabled={busy} onClick={()=>void toggle(row)} className="text-gray-500 underline">{row.active?'중지':'재개'}</button>{row.managerId && managers.find(m=>m.id===row.managerId)?.protected && <input aria-label={row.title+' 담당자 비밀번호'} type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={rowPins[row.id || ''] || ''} onChange={e=>setRowPins(old=>({...old,[row.id || '']:e.target.value.replace(/\D/g,'')}))} placeholder="담당자 비밀번호 4자리" className="border rounded p-1 w-40" />}</div>}</td></tr>)}</tbody></table></div>
      {externalEnabled ? <div className="flex flex-wrap gap-3 items-center text-xs text-gray-600"><span>외부 분석: 대기 {delivery.pending} · 전송 중 {delivery.sending} · 실패 {delivery.failed} · 확인 필요 {delivery.exhausted} · 완료 {delivery.sent}</span><button disabled={busy} onClick={()=>void dispatch()} className="border bg-white rounded-lg p-2">대기 이벤트 전송</button></div> : <p className="text-xs text-gray-500">외부 분석 미연결 · GA4·TikTok은 추후 설정합니다.</p>}
      <p className="text-xs text-gray-500 leading-relaxed">한국 시간 기준 · 방문자는 익명 브라우저 기준 · 방문과 주문서는 30분 세션별 집계 · 마지막 영상 링크 클릭 후 30일 이내 같은 브라우저로 재방문해 만든 주문도 서버 결제 확인 시 집계 · 다른 영상 링크는 새 영상으로 변경, 공통 프로필 링크는 영상 미확인으로 초기화 · 결제 매출은 배송비 포함 · 입금대기·취소·환불 확인 주문 제외. 영상 설정을 수정해도 기존 링크와 수집된 통계는 유지됩니다. 담당자별 실적은 현재 영상 담당자를 기준으로 분류합니다.</p>
    </div>
  </main>
}

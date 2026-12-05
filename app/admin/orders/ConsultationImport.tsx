'use client'

import { useEffect, useRef, useState } from 'react'
import { matchConsultationProduct } from '@/lib/consultation-product-match'
import type { ConsultationDraft, ImportProduct, ReviewedConsultation } from '@/lib/consultation-order'

type Line = ConsultationDraft['items'][number] & { id: string; product?: ImportProduct; autoMatch?: boolean }
const field = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm'

function ProductMatch({ line, onChange, onRemove }: { line: Line; onChange: (v: Line) => void; onRemove: () => void }) {
  const [results, setResults] = useState<ImportProduct[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const abort = useRef<AbortController | null>(null)
  const generation = useRef(0)
  const latest = useRef({ line, onChange })
  latest.current = { line, onChange }
  useEffect(() => {
    if (line.autoMatch && line.keyword.trim()) void search(true)
    return () => { abort.current?.abort(); ++generation.current }
    // Search once for the extracted line; typing must not trigger requests.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  async function search(automatic = false) {
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    const id = ++generation.current
    setLoading(true); setError('')
    try {
      const data = await matchConsultationProduct(line.keyword, line.option, controller.signal)
      if (id !== generation.current || controller.signal.aborted) return
      const current = latest.current
      if (automatic && data.product && !current.line.note.trim()) {
        current.onChange({ ...current.line, product: data.product })
        setResults([])
      } else {
        setResults(data.products)
        if (!data.products.length) setError('일치하는 상품이 없습니다. 키워드·색상·규격을 수정한 뒤 다시 검색해주세요.')
      }
    } catch { if (!controller.signal.aborted) setError('상품 검색에 실패했습니다. 다시 시도해주세요.') }
    finally { if (id === generation.current) setLoading(false) }
  }
  return <div className="space-y-2 rounded-xl border border-gray-200 bg-white p-3">
    <div className="flex items-center justify-between gap-2"><strong className="text-sm">상품 확인</strong><button type="button" onClick={onRemove} className="text-xs text-red-600">이 항목 제외</button></div>
    {(line.option || line.note) && <p className="break-words text-xs text-amber-800">{line.option} {line.note}</p>}
    <div className="flex gap-2"><input aria-label="추출한 상품 키워드" className={field} value={line.keyword} maxLength={100} onChange={e => { abort.current?.abort(); ++generation.current; setLoading(false); setResults([]); onChange({ ...line, keyword: e.target.value, product: undefined }) }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (!e.nativeEvent.isComposing && line.keyword.trim()) void search() } }} />
      <button type="button" disabled={loading || !line.keyword.trim()} onClick={() => { void search() }} className="shrink-0 rounded-lg border border-orange-300 px-3 text-sm text-orange-700 disabled:opacity-50">{loading ? '검색 중' : '다시 검색'}</button></div>
    <label className="block text-xs text-gray-600">색상·규격<input aria-label="추출한 상품 색상·규격" className={`${field} mt-1`} value={line.option} maxLength={200} placeholder="원문에 있는 색상·규격" onChange={e => { abort.current?.abort(); ++generation.current; setLoading(false); setResults([]); setError(''); onChange({ ...line, option: e.target.value, product: undefined }) }} /></label>
    <label className="flex items-center gap-3 text-sm">수량<input aria-label="추출한 상품 수량" className="w-24 rounded-lg border px-3 py-2" type="number" min={1} max={999} value={line.quantity ?? ''} onChange={e => onChange({ ...line, quantity: e.target.value ? Number(e.target.value) : null })} placeholder="확인 필요" /></label>
    {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
    {line.product && <p className="rounded-lg bg-green-50 p-2 text-sm text-green-800">확인할 상품: {line.product.name} · ₩{line.product.livePrice.toLocaleString()}</p>}
    {results.length > 0 && <div className="max-h-48 overflow-y-auto divide-y rounded-lg border">{results.map(product => <button key={product.id} type="button" onClick={() => { onChange({ ...line, product }); setResults([]) }} className="block w-full p-3 text-left text-sm hover:bg-orange-50">{product.name}<span className="block font-bold">₩{product.livePrice.toLocaleString()} · 이 상품 선택</span></button>)}</div>}
    {!line.product && <p className="text-xs text-gray-500">후보에서 상품·색상·규격이 맞는 항목만 선택해주세요. 검색 결과는 최대 10개이며, 키워드를 구체적으로 입력하면 좁힐 수 있습니다.</p>}
  </div>
}

export default function ConsultationImport({ onApply, onClose }: { onApply: (draft: ReviewedConsultation) => void; onClose: () => void }) {
  const [configured, setConfigured] = useState<boolean | null>(null)
  const [text, setText] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [previews, setPreviews] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState<ConsultationDraft | null>(null)
  const [lines, setLines] = useState<Line[]>([])
  const [sourceId, setSourceId] = useState('')
  const [reviewed, setReviewed] = useState(false)
  const inFlight = useRef(false)
  const abort = useRef<AbortController | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/admin/orders/analyze', { signal: controller.signal }).then(async r => { const d = await r.json(); if (!r.ok) throw new Error(); setConfigured(d.configured) }).catch(() => { if (!controller.signal.aborted) setError('AI 연결 상태를 확인하지 못했습니다. 다시 열어주세요.') })
    return () => { controller.abort(); abort.current?.abort() }
  }, [])
  useEffect(() => { const urls = files.map(f => URL.createObjectURL(f)); setPreviews(urls); return () => urls.forEach(url => URL.revokeObjectURL(url)) }, [files])
  function addFiles(next: File[]) {
    setError('')
    const merged = [...files, ...next]
    if (merged.length > 3 || merged.reduce((s, f) => s + f.size, 0) > 10 * 1024 * 1024) { setError('캡처는 최대 3장, 합계 10MB까지 가능합니다.'); return }
    if (next.some(f => !['image/png', 'image/jpeg', 'image/webp'].includes(f.type))) { setError('JPG, PNG, WEBP 캡처를 선택해주세요.'); return }
    setFiles(merged)
  }
  async function analyze() {
    if (inFlight.current || configured !== true) return
    inFlight.current = true; setBusy(true); setError('')
    const controller = new AbortController(); abort.current = controller
    const timeout = setTimeout(() => controller.abort(), 75000)
    try {
      const body = new FormData(); body.set('text', text); files.forEach(f => body.append('images', f))
      const response = await fetch('/api/admin/orders/analyze', { method: 'POST', body, signal: controller.signal })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || '분석에 실패했습니다.')
      setDraft(result.draft); setSourceId(result.sourceId)
      setLines(result.draft.items.map((item: ConsultationDraft['items'][number]) => ({ ...item, id: crypto.randomUUID(), autoMatch: true })))
      setReviewed(false)
    } catch (e) { setError(controller.signal.aborted ? '분석이 취소되었거나 시간이 초과되었습니다. 다시 시도해주세요.' : e instanceof Error ? e.message : '분석에 실패했습니다.') }
    finally { clearTimeout(timeout); setBusy(false); inFlight.current = false }
  }
  function apply() {
    if (!draft || !reviewed || !lines.length || lines.some(l => !l.product || !Number.isInteger(l.quantity) || Number(l.quantity) < 1 || Number(l.quantity) > 999)) { setError('모든 상품과 수량을 선택하고 확인 체크를 해주세요.'); return }
    onApply({ sourceId, name: draft.name, phone: draft.phone, address: draft.address, detailAddress: draft.detailAddress, request: draft.request, items: lines.map(l => ({ product: l.product!, quantity: l.quantity! })) })
  }
  return <div className="my-4 space-y-4 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4" onPaste={e => { if (busy || draft) return; const images = Array.from(e.clipboardData.files).filter(f => f.type.startsWith('image/')); if (images.length) { e.preventDefault(); addFiles(images) } }}>
    <div className="flex items-center justify-between"><h3 className="font-bold text-indigo-950">상담 주문 가져오기</h3><button type="button" onClick={onClose} className="text-sm text-gray-500">닫기</button></div>
    <p className="text-xs leading-relaxed text-gray-600">한 고객의 주문 상담을 올려주세요. 분석할 때 문자·이미지에 포함된 고객 정보가 OpenAI로 전송됩니다. 이 사이트에는 원본을 저장하지 않습니다. AI 결과를 확인한 후 직접 등록해주세요.</p>
    {configured === false && <p role="status" className="rounded-lg bg-amber-100 p-3 text-sm text-amber-900">AI 연결 준비 중입니다. 관리자 API 키 설정이 완료되면 분석을 사용할 수 있습니다. 기존 직접 주문은 계속 사용할 수 있습니다.</p>}
    {!draft ? <>
      <label className="block text-sm font-bold">상담 문자 붙여넣기<textarea className={`${field} mt-1`} rows={5} maxLength={12000} value={text} disabled={busy} onChange={e => setText(e.target.value)} placeholder="주문 상품, 수량, 이름, 전화번호, 주소가 담긴 상담 내용을 붙여넣으세요." /></label>
      <label className="block text-sm font-bold">상담 캡처 업로드<input ref={inputRef} className="mt-2 block w-full text-sm" type="file" accept="image/png,image/jpeg,image/webp" multiple disabled={busy} onChange={e => { addFiles(Array.from(e.target.files ?? [])); e.target.value = '' }} /></label>
      <p className="text-xs text-gray-500">휴대폰 사진첩에서 선택하거나 PC에서 캡처를 붙여넣으세요. 최대 3장 · 합계 10MB.</p>
      <div className="grid grid-cols-3 gap-2">{files.map((f, i) => <div key={`${f.name}-${i}`} className="min-w-0 rounded-lg border bg-white p-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {previews[i] && <img src={previews[i]} alt={`상담 캡처 ${i + 1}`} className="h-28 w-full object-contain" />}
        <p className="truncate text-xs">{f.name}</p><button type="button" disabled={busy} className="text-xs text-red-600" onClick={() => setFiles(prev => prev.filter((_, index) => i !== index))}>첨부 제거</button>
      </div>)}</div>
      <button type="button" onClick={analyze} disabled={busy || configured !== true || (!text.trim() && !files.length)} className="w-full rounded-xl bg-indigo-600 py-3 font-bold text-white disabled:opacity-50">{busy ? '상담 분석 중…' : 'AI로 주문 초안 만들기'}</button>
      {busy && <button type="button" onClick={() => abort.current?.abort()} className="text-sm text-gray-600">분석 취소</button>}
    </> : <>
      <p className="rounded-lg bg-white p-3 text-sm font-semibold">상품명·색상·규격으로 자동 검색합니다. 하나로 일치하는 상품은 미리 채우고, 여러 후보가 있는 항목만 선택해주세요. 수량과 고객 정보를 확인한 뒤 한 번에 반영할 수 있습니다.</p>
      <details className="rounded-lg border bg-white p-3">
        <summary className="cursor-pointer text-sm font-bold">원본 문자·캡처 펼쳐 보기</summary>
        {text && <p className="mt-2 whitespace-pre-wrap break-words text-sm">{text}</p>}
        {previews.map((url, i) => <div key={url} className="mt-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt={`검토용 원본 캡처 ${i + 1}`} className="h-auto max-h-[600px] w-full object-contain" />
        </div>)}
      </details>
      {draft.warnings.length > 0 && <ul className="list-disc space-y-1 rounded-lg bg-amber-50 p-4 pl-7 text-sm text-amber-900">{draft.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
      {([['name','주문자 이름'],['phone','전화번호'],['address','기본 주소 (도로명·건물번호)'],['detailAddress','상세주소 (동·호수)'],['request','배송 요청사항']] as const).map(([key,label]) => <label key={key} className="block text-sm font-semibold">{label}{!draft[key] && <span className="ml-2 text-amber-700">확인 필요</span>}<input className={`${field} mt-1`} value={draft[key]} maxLength={key === 'address' ? 500 : key === 'detailAddress' ? 200 : key === 'request' ? 1000 : key === 'phone' ? 50 : 100} onChange={e => { setDraft({ ...draft, [key]: e.target.value }); setReviewed(false) }} /></label>)}
      <p className="text-xs text-gray-500">주소 검색·상세주소 수정은 주문서에 반영한 뒤에도 가능합니다.</p>
      {lines.map(line => <ProductMatch key={line.id} line={line} onChange={v => { setLines(prev => prev.map(l => l.id === v.id ? v : l)); setReviewed(false) }} onRemove={() => { setLines(prev => prev.filter(l => l.id !== line.id)); setReviewed(false) }} />)}
      <button type="button" disabled={lines.length >= 20} onClick={() => setLines(prev => [...prev, { id: crypto.randomUUID(), keyword: '', quantity: null, option: '', note: '' }])} className="text-sm font-bold text-indigo-700">+ 누락된 상품 추가</button>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={reviewed} onChange={e => setReviewed(e.target.checked)} className="mt-1" />원본과 상품·옵션·수량·고객 정보를 비교해 확인했습니다.</label>
      <button type="button" disabled={!reviewed || !lines.length || lines.some(l => !l.product || !Number.isInteger(l.quantity) || Number(l.quantity) < 1 || Number(l.quantity) > 999)} onClick={apply} className="w-full rounded-xl bg-indigo-600 py-3 font-bold text-white disabled:opacity-50">확인한 내용을 주문서에 반영</button>
      <button type="button" onClick={() => { setDraft(null); setLines([]); setError('') }} className="text-sm text-gray-600">원본 수정하고 다시 분석</button>
    </>}
    {error && <p role="alert" className="text-sm font-semibold text-red-600">{error}</p>}
  </div>
}

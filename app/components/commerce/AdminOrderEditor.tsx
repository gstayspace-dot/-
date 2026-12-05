'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Product } from '@/lib/types'
import type { Selection } from '@/lib/commerce/types'
import { buildEditPayload, editForm, selectionsFromQuote, ORDER_STATUSES, PAYMENT_LABELS, type AdminOrderDetail, type AdminOrderPreview, type OrderEditForm } from '@/lib/commerce/admin-orders'
import { OrderLines, OrderReceipt, PriceSummary } from './OrderSummary'
import AddressSearchInput from '@/app/components/AddressSearchInput'

const inputClass = 'mt-1 w-full min-w-0 rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm disabled:bg-gray-100'
class ApiError extends Error { constructor(message: string, public code?: string) { super(message) } }
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { cache: 'no-store', ...init }), data = await response.json()
  if (!response.ok) throw new ApiError(data.error ?? '요청을 처리하지 못했습니다.', data.code)
  return data as T
}
export default function AdminOrderEditor({ orderId, onClose, onSaved }: { orderId: string; onClose: () => void; onSaved: () => void }) {
  const [detail, setDetail] = useState<AdminOrderDetail | null>(null), [form, setForm] = useState<OrderEditForm | null>(null)
  const [lines, setLines] = useState<Selection[]>([]), [editing, setEditing] = useState(false), [loading, setLoading] = useState(true)
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [saving, setSaving] = useState(false), [conflict, setConflict] = useState(false)
  const [preview, setPreview] = useState<{ key: string; value: AdminOrderPreview } | null>(null), [previewLoading, setPreviewLoading] = useState(false), [previewError, setPreviewError] = useState('')
  const [products, setProducts] = useState<Product[]>([]), [catalog, setCatalog] = useState<Record<string, Product>>({}), [catalogError, setCatalogError] = useState('')
  const [search, setSearch] = useState(''), [addId, setAddId] = useState(''), [addOption, setAddOption] = useState(''), [addQuantity, setAddQuantity] = useState('1'), [discard, setDiscard] = useState(false)
  const requestRevision = useRef(0), saveLock = useRef(false), failedProducts = useRef(new Set<string>())
  const closeRef = useRef<() => void>(() => {})
  const [catalogRetry, setCatalogRetry] = useState(0)
  const load = useCallback(async () => {
    const revision = ++requestRevision.current
    setLoading(true); setError(''); setNotice('')
    try {
      const data = await api<AdminOrderDetail>(`/api/admin/orders/${orderId}`)
      if (revision !== requestRevision.current) return
      setDetail(data); setForm(editForm(data.order)); setLines(selectionsFromQuote(data.quote)); setEditing(false); setConflict(false); setPreview(null)
    } catch (err) { if (revision === requestRevision.current) setError(err instanceof Error ? err.message : '주문 상세를 불러오지 못했습니다.') }
    finally { if (revision === requestRevision.current) setLoading(false) }
  }, [orderId])
  const invalidate = useCallback(() => { requestRevision.current++ }, [])
  useEffect(() => { void load(); return invalidate }, [load, invalidate])
  const dirty = !!detail && !!form && (JSON.stringify(form) !== JSON.stringify(editForm(detail.order)) || JSON.stringify(lines) !== JSON.stringify(selectionsFromQuote(detail.quote)))
  const close = useCallback(() => { if (saving) return; if (editing && dirty) { setDiscard(true); document.getElementById('admin-order-dialog')?.scrollTo({ top: 0, behavior: 'smooth' }) } else onClose() }, [saving, editing, dirty, onClose])
  closeRef.current = close
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    document.getElementById('admin-order-close')?.focus()
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); closeRef.current() }
      if (event.key === 'Tab') {
        const nodes = Array.from(document.querySelectorAll<HTMLElement>('#admin-order-dialog button:not(:disabled), #admin-order-dialog input:not(:disabled), #admin-order-dialog select:not(:disabled), #admin-order-dialog textarea:not(:disabled), #admin-order-dialog a[href]')).filter(node => node.getClientRects().length)
        if (event.shiftKey && document.activeElement === nodes[0]) { event.preventDefault(); nodes[nodes.length - 1]?.focus() }
        if (!event.shiftKey && document.activeElement === nodes[nodes.length - 1]) { event.preventDefault(); nodes[0]?.focus() }
      }
    }
    document.addEventListener('keydown', handler)
    return () => { document.removeEventListener('keydown', handler); previous?.focus() }
  }, [])
  useEffect(() => {
    if (!editing || detail?.legacy) return
    const controller = new AbortController()
    setCatalogError('')
    api<Product[]>('/api/products?includeHidden=true', { signal: controller.signal }).then(data => { if (!controller.signal.aborted) setProducts(data) }).catch(() => { if (!controller.signal.aborted) setCatalogError('추가할 상품 목록을 불러오지 못했습니다. 다시 편집을 열어 확인해 주세요.') })
    return () => controller.abort()
  }, [editing, detail?.legacy, catalogRetry])
  useEffect(() => {
    if (!editing || detail?.legacy) return
    const controller = new AbortController()
    const ids = Array.from(new Set([...lines.map(l => l.productId), ...(addId ? [addId] : [])])).filter(id => !catalog[id] && !failedProducts.current.has(id))
    if (!ids.length) return
    void Promise.all(ids.map(async id => {
      try { return await api<Product>(`/api/products/${id}?includeHidden=true`, { signal: controller.signal }) } catch { if (!controller.signal.aborted) failedProducts.current.add(id); return null }
    })).then(rows => { if (!controller.signal.aborted && rows.some(Boolean)) setCatalog(old => ({ ...old, ...Object.fromEntries(rows.filter((p): p is Product => !!p).map(p => [p.id, p])) })) })
    return () => controller.abort()
    // A failed product lookup keeps order snapshots available for metadata-only edits.
  }, [editing, detail?.legacy, lines, addId, catalog, catalogRetry])
  const built = useMemo(() => {
    if (!detail || !form) return { payload: null, error: '' }
    try { return { payload: buildEditPayload(detail, form, lines), error: '' } }
    catch (err) { return { payload: null, error: err instanceof Error ? err.message : '입력 내용을 확인해 주세요.' } }
  }, [detail, form, lines])
  const payloadKey = JSON.stringify(built.payload)
  const hasPayload = !!built.payload
  useEffect(() => {
    if (!editing || !hasPayload || conflict) { setPreview(null); setPreviewLoading(false); return }
    const controller = new AbortController()
    setPreviewLoading(true); setPreviewError('')
    const timer = setTimeout(() => {
      void api<AdminOrderPreview>(`/api/admin/orders/${orderId}/quote`, { method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json' }, body: payloadKey })
        .then(value => { if (!controller.signal.aborted) setPreview({ key: payloadKey, value }) })
        .catch(err => { if (!controller.signal.aborted) { setPreview(null); setPreviewError(err instanceof Error ? err.message : '변경안을 확인하지 못했습니다.'); if (err instanceof ApiError && err.code === 'VERSION_CONFLICT') setConflict(true) } })
        .finally(() => { if (!controller.signal.aborted) setPreviewLoading(false) })
    }, 300)
    return () => { clearTimeout(timer); controller.abort() }
  }, [editing, payloadKey, hasPayload, orderId, conflict])
  async function save() {
    if (saveLock.current || !detail || !built.payload || preview?.key !== payloadKey || previewLoading || conflict || !dirty) return
    saveLock.current = true; setSaving(true); setError(''); setNotice('')
    try {
      const data = await api<{ order: AdminOrderDetail['order']; quote?: AdminOrderDetail['quote'] }>(`/api/admin/orders/${orderId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: payloadKey })
      const saved = { ...detail, order: data.order, quote: data.quote ?? detail.quote }
      setDetail(saved); setForm(editForm(saved.order)); setLines(selectionsFromQuote(saved.quote)); setEditing(false); setPreview(null); setNotice('주문 변경사항을 저장했습니다.'); onSaved()
    } catch (err) { setError(err instanceof Error ? err.message : '저장 결과를 확인하지 못했습니다. 입력 내용은 유지됩니다.'); if (err instanceof ApiError && err.code === 'VERSION_CONFLICT') setConflict(true) }
    finally { saveLock.current = false; setSaving(false) }
  }
  function resetChanges() { if (!detail || saving) return; setForm(editForm(detail.order)); setLines(selectionsFromQuote(detail.quote)); setError(''); setPreviewError(''); setNotice('') }
  function changeLine(id: string, value: Partial<Selection>) { setLines(old => old.map(l => l.lineId === id ? { ...l, ...value } : l)) }
  function addProduct() {
    const product = catalog[addId]
    if (!product || !product.supplierId || !product.supplier?.is_active) { setError('출고지와 상품 상세를 확인한 뒤 추가해 주세요.'); return }
    if ((product.requiresOptions || (product.options?.length ?? 0) > 0) && !addOption) { setError('추가할 상품의 필수 옵션을 선택해 주세요.'); return }
    const count = Number(addQuantity)
    if (!Number.isInteger(count) || count < 1 || count > 9999) { setError('상품 수량은 1~9,999개로 입력해 주세요.'); return }
    setLines(old => [...old, { lineId: crypto.randomUUID(), productId: product.id, optionId: addOption || null, quantity: count, addons: [] }]); setAddId(''); setAddOption(''); setAddQuantity('1'); setError('')
  }
  const order = detail?.order
  const blocked = !!order && (!!order.deleted_at || (!detail?.legacy && (order.inventory_state === 'released' || ['confirming', 'payment_review'].includes(order.payment_status ?? '') || (order.inventory_state === 'reserved' && !!order.expires_at && new Date(order.expires_at).getTime() <= Date.now()))))
  const paymentLocked = !!order?.payment_key || (order?.payment_amount ?? 0) > 0
  const addProductDetail = catalog[addId]
  return <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-2 sm:p-5"><section id="admin-order-dialog" role="dialog" aria-modal="true" aria-labelledby="admin-order-title" className="max-h-[96vh] w-full max-w-5xl overflow-y-auto rounded-2xl bg-white shadow-xl">
    <header className="sticky top-0 z-10 flex items-center gap-3 border-b bg-white p-4"><h2 id="admin-order-title" className="min-w-0 flex-1 text-base font-bold">주문 상세 {orderId.slice(0, 8).toUpperCase()}{editing ? ' · 수정 중' : ''}</h2><button id="admin-order-close" type="button" disabled={saving} onClick={close} className="rounded-xl border px-3 py-2 text-sm">닫기</button></header>
    <div className="space-y-4 p-4 sm:p-5">
      {discard && <div role="alert" className="space-y-2 rounded-xl bg-orange-50 p-3 text-sm"><p>수정한 내용이 아직 저장되지 않았습니다.</p><button type="button" onClick={() => setDiscard(false)} className="mr-4 font-bold underline">계속 편집</button><button type="button" onClick={onClose} className="font-bold text-red-700 underline">저장하지 않고 닫기</button></div>}
      {loading && <p role="status">주문 상세를 불러오고 있습니다.</p>}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}{notice && <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
      {conflict && <div role="alert" className="space-y-2 rounded-xl bg-red-50 p-3 text-sm text-red-800"><p>다른 변경이 저장되었습니다. 현재 입력 내용은 유지되며 덮어쓰지 않습니다.</p><button type="button" onClick={() => void load()} className="font-bold underline">입력한 변경을 버리고 최신 주문 불러오기</button></div>}
      {!loading && !detail && <button type="button" onClick={() => void load()} className="rounded-xl border p-3 text-sm">다시 불러오기</button>}
      {detail && form && !loading && (!editing ? <>
        {detail.legacy ? <><div className="space-y-1 rounded-xl bg-orange-50 p-3 text-sm"><p className="font-bold">기존 주문 상태: {detail.order.status}</p><p>{detail.order.recipient_name ?? detail.order.customer_name} · {detail.order.recipient_phone ?? detail.order.customer_phone}</p><p>{detail.order.recipient_address ?? detail.order.customer_address}</p></div><OrderLines quote={detail.quote} /><PriceSummary quote={detail.quote} /></> : <OrderReceipt result={{ order: { ...detail.order, version: detail.order.version ?? 1, payment_status: detail.order.payment_status ?? 'pending', payment_method: detail.order.payment_method ?? '', inventory_state: detail.order.inventory_state ?? 'legacy', expires_at: detail.order.expires_at ?? '', recipient_name: detail.order.recipient_name ?? detail.order.customer_name, recipient_phone: detail.order.recipient_phone ?? detail.order.customer_phone, recipient_address: detail.order.recipient_address ?? detail.order.customer_address }, quote: detail.quote }} />}
        <p className="rounded-xl bg-gray-50 p-3 text-sm">관리자 메모: {detail.order.admin_memo || '없음'}</p>
        {detail.legacy && <p className="text-xs text-gray-600">기존 주문의 총액·상품 내역·재고 처리 이력을 보존합니다. 수령인과 결제 기록, 메모를 수정할 수 있습니다.</p>}
        {blocked && <p className="text-sm text-gray-600">보관·취소·만료되었거나 결제 확인 중인 주문은 수정할 수 없습니다.</p>}
        <button type="button" disabled={blocked} onClick={() => { failedProducts.current.clear(); setCatalog({}); setEditing(true); setNotice('') }} className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white disabled:opacity-40">수정하기</button>
      </> : <>
        <fieldset disabled={saving} className="space-y-5">
          <legend className="mb-3 text-base font-bold">주문 정보 수정</legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><label className="text-sm font-semibold">수령인 이름<input aria-label="수령인 이름" value={form.recipientName} maxLength={200} onChange={e => setForm({ ...form, recipientName: e.target.value })} className={inputClass} /></label><label className="text-sm font-semibold">수령인 연락처<input aria-label="수령인 연락처" type="tel" value={form.recipientPhone} maxLength={30} onChange={e => setForm({ ...form, recipientPhone: e.target.value })} className={inputClass} /></label></div>
          <div><p className="mb-1 text-sm font-semibold">수령인 배송 주소</p><AddressSearchInput value={form.recipientAddress} onChange={recipientAddress => setForm({ ...form, recipientAddress })} /></div>
          <label className="block text-sm font-semibold">관리자 메모<textarea aria-label="관리자 메모" value={form.adminMemo} maxLength={5000} onChange={e => setForm({ ...form, adminMemo: e.target.value })} rows={3} className={inputClass} /></label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><label className="text-sm font-semibold">결제 방식<select aria-label="결제 방식" value={form.paymentMethod} disabled={paymentLocked} onChange={e => setForm({ ...form, paymentMethod: e.target.value, paymentAction: 'keep' })} className={inputClass}>{!['bank', 'card'].includes(form.paymentMethod) && <option value={form.paymentMethod}>{form.paymentMethod || '기존 방식 유지 / 미지정'}</option>}<option value="bank">계좌이체</option><option value="card">카드·간편결제 (PG)</option></select></label><label className="text-sm font-semibold">주문 상태<select aria-label="주문 상태" value={form.status} onChange={e => setForm({ ...form, status: e.target.value })} className={inputClass}>{ORDER_STATUSES.map(status => <option key={status}>{status}</option>)}</select></label></div>
          <div className="space-y-2 rounded-xl bg-gray-50 p-3 text-sm"><p>기록된 결제 상태: <strong>{detail.legacy && !detail.order.payment_amount ? `기존 기록 (${detail.order.status})` : PAYMENT_LABELS[detail.order.payment_status ?? 'pending'] ?? detail.order.payment_status}</strong></p><p>기록된 실제 결제액: {(detail.order.payment_amount ?? 0).toLocaleString()}원</p><label className="block font-semibold">결제 상태 변경<select aria-label="결제 상태 변경" value={form.paymentAction} disabled={form.paymentMethod !== 'bank' || !!detail.order.payment_key} onChange={e => setForm({ ...form, paymentAction: e.target.value as OrderEditForm['paymentAction'] })} className={inputClass}><option value="keep">기존 기록 유지</option><option value="pending" disabled={(detail.order.payment_amount ?? 0) > 0}>입금 대기</option><option value="paid">실제 입금 확인</option></select></label>{form.paymentAction === 'paid' && <label className="block font-semibold">실제 누적 입금액 (원)<input type="number" min={1} step={1} value={form.paidAmount} onChange={e => setForm({ ...form, paidAmount: e.target.value })} className={inputClass} /></label>}<p className="text-xs leading-relaxed text-gray-500">실제 입금액을 확인한 경우에만 기록합니다. PG 승인 결과는 수동 변경하지 않으며, 금액 변경에 따른 추가 결제·실제 환불은 별도로 처리합니다.</p></div>
          <section className="space-y-3"><div className="flex items-center justify-between gap-2"><h3 className="text-base font-bold">주문 상품 · 옵션 · 수량</h3>{!detail.legacy && <button type="button" onClick={() => setLines(selectionsFromQuote(detail.quote))} className="text-xs font-bold underline">상품 변경 되돌리기</button>}</div>
            {detail.legacy ? <><p className="rounded-xl bg-orange-50 p-3 text-sm">재고 차감 이력이 없는 기존 주문입니다. 상품 변경과 재고 처리는 이관 확인 후 진행할 수 있습니다.</p><OrderLines quote={detail.quote} /></> : <>
              {lines.map((line, index) => {
                const product = catalog[line.productId], old = detail.quote.items.find(i => i.lineId === line.lineId && i.kind === 'product')
                const name = old?.productName ?? product?.name ?? '상품 확인 중'
                const addons = product?.addons ?? []
                return <div key={line.lineId} className="space-y-3 rounded-xl border border-gray-200 p-3"><div className="flex items-start justify-between gap-2"><h4 className="text-sm font-bold">상품 {index + 1}: {name}</h4><button type="button" aria-label={`상품 ${index + 1} 삭제`} onClick={() => setLines(old => old.filter(l => l.lineId !== line.lineId))} className="shrink-0 text-xs font-bold text-red-700">삭제</button></div>
                  {product ? <><p className="text-xs text-gray-500">{product.supplier?.name ?? '출고지 미지정'}</p>{(product.requiresOptions || product.options?.length || line.optionId) ? <label className="block text-xs font-semibold">필수 옵션<select aria-label={`상품 ${index + 1} 옵션`} value={line.optionId ?? ''} onChange={e => changeLine(line.lineId, { optionId: e.target.value || null })} className={inputClass}><option value="">옵션 선택</option>{(product.options ?? []).map(o => <option key={o.id} value={o.id} disabled={!o.is_active}>{o.option_name}: {o.option_value} · 추가 {o.additional_price.toLocaleString()}원 · 판매 가능 {o.stock}개{!o.is_active ? ' (판매 중지)' : ''}</option>)}</select></label> : <p className="text-xs text-gray-500">기본 상품</p>}</> : <p className="text-xs text-gray-500">{failedProducts.current.has(line.productId) ? '현재 상품 정보를 불러오지 못했습니다.' : '현재 상품 정보를 확인 중입니다.'} 기존 주문 정보는 유지됩니다. <button type="button" onClick={() => { failedProducts.current.delete(line.productId); setCatalogRetry(n => n + 1) }} className="font-bold underline">다시 확인</button></p>}
                  <label className="block text-xs font-semibold">상품 수량<input aria-label={`상품 ${index + 1} 수량`} type="number" min={1} max={9999} step={1} value={line.quantity || ''} onChange={e => changeLine(line.lineId, { quantity: Number(e.target.value) })} className={inputClass} /></label>
                  <div className="space-y-2"><p className="text-xs font-bold">추가 구성상품</p>{addons.filter(a => a.is_active || line.addons?.some(s => s.addonId === a.id)).map(addon => {
                    const selected = line.addons?.find(a => a.addonId === addon.id)
                    return <div key={addon.id} className="space-y-2 rounded-lg bg-gray-50 p-2 text-xs"><label className="flex items-center gap-2"><input type="checkbox" aria-label={`상품 ${index + 1} ${addon.addon_name} 선택`} checked={!!selected} disabled={!selected && !addon.is_active} onChange={e => changeLine(line.lineId, { addons: [...(line.addons ?? []).filter(a => a.addonId !== addon.id), ...(e.target.checked ? [{ addonId: addon.id, quantity: 1 }] : [])] })} />{addon.addon_name} · {addon.price.toLocaleString()}원 · 판매 가능 {addon.stock}개{!addon.is_active ? ' (판매 중지)' : ''}</label>{selected && <input aria-label={`상품 ${index + 1} ${addon.addon_name} 수량`} type="number" min={1} max={9999} step={1} value={selected.quantity || ''} onChange={e => changeLine(line.lineId, { addons: (line.addons ?? []).map(a => a.addonId === addon.id ? { ...a, quantity: Number(e.target.value) } : a) })} className={inputClass} />}</div>
                  })}{!addons.length && (line.addons ?? []).map(a => <p key={a.addonId}>기존 추가상품 {a.quantity}개 (주문 정보 유지)</p>)}</div>
                </div>
              })}
              <div className="space-y-3 rounded-xl border border-dashed border-blue-300 bg-blue-50/30 p-3"><h4 className="text-sm font-bold">상품 추가</h4>{catalogError && <p role="alert" className="text-xs text-red-700">{catalogError} <button type="button" onClick={() => { failedProducts.current.clear(); setCatalogRetry(n => n + 1) }} className="font-bold underline">상품 목록 다시 확인</button></p>}<label className="block text-xs font-semibold">상품 검색<input value={search} onChange={e => setSearch(e.target.value)} className={inputClass} placeholder="상품명 또는 브랜드" /></label><label className="block text-xs font-semibold">추가할 상품<select aria-label="추가할 상품" value={addId} onChange={e => { setAddId(e.target.value); setAddOption('') }} className={inputClass}><option value="">상품 선택</option>{products.filter(p => `${p.name} ${p.brand}`.toLowerCase().includes(search.toLowerCase())).map(p => <option key={p.id} value={p.id} disabled={!p.supplierId || !p.isVisible}>{p.name} · {p.livePrice.toLocaleString()}원{!p.supplierId ? ' (출고지 미지정)' : !p.isVisible ? ' (숨김)' : ''}</option>)}</select></label>
                {addProductDetail && (addProductDetail.requiresOptions || (addProductDetail.options?.length ?? 0) > 0) && <label className="block text-xs font-semibold">추가할 필수 옵션<select aria-label="추가할 필수 옵션" value={addOption} onChange={e => setAddOption(e.target.value)} className={inputClass}><option value="">필수 옵션 선택</option>{addProductDetail.options?.filter(o => o.is_active).map(o => <option key={o.id} value={o.id}>{o.option_name}: {o.option_value} · 판매 가능 {o.stock}개</option>)}</select></label>}
                <label className="block text-xs font-semibold">추가할 수량<input type="number" min={1} max={9999} step={1} value={addQuantity} onChange={e => setAddQuantity(e.target.value)} className={inputClass} /></label><button type="button" disabled={!addProductDetail} onClick={addProduct} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-40">선택 상품 추가</button>
              </div>
            </>}
          </section>
        </fieldset>
        <section aria-label="주문 수정 미리보기" className="space-y-3 rounded-2xl border border-orange-200 p-3"><h3 className="font-bold">변경안 확인</h3>{built.error && <p role="alert" className="text-sm text-red-700">{built.error}</p>}{previewLoading && <p role="status" className="text-sm text-gray-500">배송비·결제 차액·재고를 서버에서 확인 중입니다.</p>}{previewError && <p role="alert" className="text-sm text-red-700">{previewError}</p>}{preview?.key === payloadKey && !previewLoading && <><PriceSummary quote={preview.value.quote} /><div className="space-y-1 rounded-xl bg-gray-50 p-3 text-sm"><p>저장 후 주문 상태: <strong>{preview.value.status}</strong></p><p>저장 후 결제 상태: <strong>{detail.legacy && form.paymentAction === 'keep' && detail.order.payment_amount == null && form.status === detail.order.status ? '기존 결제 기록 유지' : PAYMENT_LABELS[preview.value.paymentStatus] ?? preview.value.paymentStatus}</strong></p><p>기록될 실제 결제액: {preview.value.paidAmount.toLocaleString()}원</p><p className="font-bold text-orange-800">{detail.legacy && detail.order.payment_amount == null && form.paymentAction === 'keep' ? '실제 결제액 미등록: 과거 결제·환불 내역 확인 필요' : preview.value.paymentDifference < 0 ? `환불 필요액: ${(-preview.value.paymentDifference).toLocaleString()}원` : `${preview.value.paidAmount > 0 ? '추가 결제 필요액' : '미결제 금액'}: ${preview.value.paymentDifference.toLocaleString()}원`}</p></div><div className="space-y-2"><h4 className="text-sm font-bold">재고 변경 예정</h4>{preview.value.stockChanges.length ? preview.value.stockChanges.map(stock => <p key={`${stock.kind}:${stock.id}`} className="rounded-xl bg-gray-50 p-3 text-xs">{stock.label} · {stock.delta < 0 ? `${-stock.delta}개 차감` : `${stock.delta}개 복원`} · 판매 가능 {stock.available} → {stock.after}개</p>) : <p className="text-xs text-gray-500">재고 수량 변경 없음</p>}<p className="text-xs text-gray-500">미리보기는 재고를 변경하지 않습니다. 저장 시 최신 재고를 다시 확인합니다.</p></div></>}</section>
        <div className="flex flex-wrap gap-2"><button type="button" disabled={saving} onClick={resetChanges} className="rounded-xl border px-4 py-3 text-sm font-bold">변경 되돌리기</button><button type="button" disabled={saving || !dirty || !built.payload || previewLoading || preview?.key !== payloadKey || conflict} onClick={() => void save()} className="flex-1 rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-40">{saving ? '저장 중...' : '변경사항 저장'}</button></div>
      </>)}
    </div>
  </section></div>
}

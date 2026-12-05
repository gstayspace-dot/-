'use client'
import { useCallback, useEffect, useState } from 'react'
import { newQuickOptionRow, quickOptionRowsError, toQuickOptionPayload, type QuickOptionKind, type QuickOptionRow } from '@/lib/quick-options'
import type { PurchaseChoice, PurchaseConfig } from '@/lib/purchase-config'

const input = 'w-full rounded-lg border border-gray-200 px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400'

export function QuickOptionRows({ rows, onChange, optionLabel, onOptionLabelChange, disabled = false }: {
  rows: QuickOptionRow[]
  onChange: (rows: QuickOptionRow[]) => void
  optionLabel: string
  onOptionLabelChange: (value: string) => void
  disabled?: boolean
}) {
  const update = (key: string, patch: Partial<QuickOptionRow>) => onChange(rows.map(row => row.key === key ? { ...row, ...patch } : row))
  const move = (index: number, step: number) => {
    // Order only matters inside one kind, so swap with the nearest row of the same kind.
    let target = index + step
    while (target >= 0 && target < rows.length && rows[target].kind !== rows[index].kind) target += step
    if (target < 0 || target >= rows.length) return
    const next = [...rows];[next[index], next[target]] = [next[target], next[index]]
    onChange(next)
  }
  function remove(row: QuickOptionRow) {
    if (row.created && !window.confirm(`"${row.label}" 옵션을 지울까요?\n저장하면 고객 화면에서 숨겨집니다. 지난 주문 기록은 그대로 남습니다.`)) return
    onChange(rows.filter(r => r.key !== row.key))
  }
  const section = (kind: QuickOptionKind, title: string, hint: string) => {
    const list = rows.map((row, index) => ({ row, index })).filter(({ row }) => row.kind === kind)
    return <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div><h4 className="text-sm font-bold text-gray-800">{title}</h4><p className="text-[11px] text-gray-500">{hint}</p></div>
        <button type="button" disabled={disabled} onClick={() => onChange([...rows, newQuickOptionRow(kind)])} className="whitespace-nowrap rounded-lg border border-orange-300 bg-white px-3 py-1.5 text-xs font-bold text-orange-600 disabled:opacity-40">+ 줄 추가</button>
      </div>
      {list.length > 0 && <div className="space-y-2">
        {list.map(({ row, index }, position) => <div key={row.key} className="space-y-1.5 rounded-lg border border-gray-200 bg-white p-2">
          <div className="flex items-center gap-1.5">
            <span className="w-5 shrink-0 text-center text-[11px] font-bold text-gray-400">{position + 1}</span>
            <input aria-label={`${title} ${index + 1} 이름`} value={row.label} maxLength={200} disabled={disabled} placeholder={kind === 'variants' ? '이름 (예: 화이트)' : '이름 (예: 전용 거치대)'} onChange={e => update(row.key, { label: e.target.value })} className={`min-w-0 flex-1 ${input}`} />
            <button type="button" aria-label={`${title} ${index + 1} 위로`} disabled={disabled || position === 0} onClick={() => move(index, -1)} className="shrink-0 px-1 text-gray-500 disabled:opacity-30">▲</button>
            <button type="button" aria-label={`${title} ${index + 1} 삭제`} disabled={disabled} onClick={() => remove(row)} className="shrink-0 px-1 text-base font-bold text-red-500">×</button>
          </div>
          <div className="flex items-center gap-2 pl-[1.625rem] text-xs text-gray-600">
            <label className="flex min-w-0 flex-[3] items-center gap-1 whitespace-nowrap">판매가<input aria-label={`${title} ${index + 1} 판매가`} type="number" inputMode="numeric" min={0} value={row.livePrice} disabled={disabled} placeholder="0" onChange={e => update(row.key, { livePrice: e.target.value })} className={`min-w-0 flex-1 ${input}`} />원</label>
            <label className="flex min-w-0 flex-[2] items-center gap-1 whitespace-nowrap">재고<input aria-label={`${title} ${index + 1} 재고`} type="number" inputMode="numeric" min={0} value={row.quantity} disabled={disabled} placeholder="0" onChange={e => update(row.key, { quantity: e.target.value })} className={`min-w-0 flex-1 ${input}`} />개</label>
          </div>
        </div>)}
      </div>}
    </div>
  }
  return <div className="space-y-4">
    <label className="block text-xs font-semibold text-gray-600">옵션 종류 이름
      <input aria-label="옵션 종류 이름" value={optionLabel} maxLength={40} disabled={disabled} placeholder="색상" onChange={e => onOptionLabelChange(e.target.value)} className={`mt-1 ${input}`} />
      <span className="mt-1 block text-[11px] font-normal text-gray-500">고객 화면에 &quot;{optionLabel.trim() || '색상'} 선택&quot;처럼 표시됩니다. 예: 색상, 사이즈, 구성</span>
    </label>
    {section('variants', `${optionLabel.trim() || '색상'} (필수 선택)`, '고객이 이 중 하나 이상을 꼭 골라야 주문됩니다.')}
    {section('addons', '추가 구성 (선택 구매)', '함께 사면 좋은 상품. 고르지 않아도 주문됩니다.')}
    <p className="rounded-lg bg-orange-50 p-2 text-[11px] leading-relaxed text-orange-800">각 줄은 저장할 때 대표 상품의 거래처·이미지·브랜드·분류를 이어받아 자동으로 등록됩니다. 따로 상품을 올리지 않아도 되고, 주문관리·수기 주문에서는 &quot;대표 상품명 / 옵션명&quot;으로 검색됩니다. 필수 옵션이 있으면 위 대표 판매가는 목록에 보이는 대표 가격이고, 실제 결제 금액은 고른 옵션의 판매가입니다.</p>
  </div>
}

function rowsFromConfig(config: PurchaseConfig, products: Array<{ id: string; livePrice: number; quantity: number }>): QuickOptionRow[] {
  const toRow = (kind: QuickOptionKind) => (choice: PurchaseChoice): QuickOptionRow => {
    const product = products.find(p => p.id === choice.productId)
    return { key: `${kind}-${choice.productId}`, kind, productId: choice.productId, created: choice.created === true, label: choice.label, livePrice: product ? String(product.livePrice) : '', quantity: product ? String(product.quantity) : '' }
  }
  return [...config.variants.map(toRow('variants')), ...config.addons.map(toRow('addons'))]
}

/** Edit mode: load, change and save the representative product's options in place. */
export function QuickOptionsPanel({ productId, onSaved }: { productId: string; onSaved?: () => void }) {
  const [rows, setRows] = useState<QuickOptionRow[]>([])
  const [optionLabel, setOptionLabel] = useState('')
  const [version, setVersion] = useState<string | null>(null)
  const [busy, setBusy] = useState(true), [error, setError] = useState(''), [notice, setNotice] = useState('')
  const load = useCallback(async () => {
    setBusy(true); setError('')
    try {
      const response = await fetch(`/api/products/${productId}/configuration`, { cache: 'no-store' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || '옵션을 불러오지 못했습니다.')
      setRows(rowsFromConfig(data.config, data.products)); setOptionLabel(data.config.optionLabel ?? ''); setVersion(data.version)
    } catch (e) { setError(e instanceof Error ? e.message : '옵션을 불러오지 못했습니다.') } finally { setBusy(false) }
  }, [productId])
  useEffect(() => { void load() }, [load])
  async function save() {
    if (busy || version === null) return
    const message = quickOptionRowsError(rows)
    if (message) { setError(message); return }
    setBusy(true); setError(''); setNotice('')
    try {
      const response = await fetch(`/api/products/${productId}/quick-options`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(toQuickOptionPayload(rows, version, optionLabel)) })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || `저장 실패 (${response.status})`)
      setNotice(['옵션을 저장했습니다.', data.created ? `새 옵션 ${data.created}개 등록.` : '', data.hidden ? `지운 옵션 ${data.hidden}개는 고객 화면에서 숨겼습니다.` : '', ...(data.warnings ?? [])].filter(Boolean).join(' '))
      await load()
      onSaved?.()
    } catch (e) { setError(e instanceof Error ? e.message : '옵션 저장에 실패했습니다.'); setBusy(false) }
  }
  return <section aria-label="옵션 · 추가 구성 만들기" className="space-y-3 rounded-xl border border-orange-300 bg-orange-50/40 p-3">
    <div className="flex items-center justify-between"><h3 className="font-bold">옵션 · 추가 구성 만들기</h3><button type="button" onClick={() => void load()} disabled={busy} className="text-xs text-gray-500 underline disabled:opacity-40">다시 불러오기</button></div>
    <QuickOptionRows rows={rows} onChange={next => { setRows(next); setNotice('') }} optionLabel={optionLabel} onOptionLabelChange={setOptionLabel} disabled={busy} />
    <button type="button" onClick={() => void save()} disabled={busy || version === null} className="w-full rounded-lg bg-orange-500 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40">{busy ? '처리 중…' : '옵션 저장'}</button>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    {notice && <p role="status" className="text-sm text-green-700">{notice}</p>}
  </section>
}

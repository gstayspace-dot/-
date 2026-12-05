'use client'

import type { Supplier } from '@/lib/commerce/types'
import type { ProductCommerceDraft } from '@/lib/commerce/product-form'

const inputClass = 'w-full min-w-0 rounded-lg border border-gray-200 bg-white px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 disabled:bg-gray-100'
type Props = { value: ProductCommerceDraft; onChange: (value: ProductCommerceDraft) => void; suppliers: Supplier[]; disabled?: boolean }
export default function ProductCommerceFields({ value, onChange, suppliers, disabled }: Props) {
  const supplier = suppliers.find(s => s.id === value.supplierId)
  return (
    <fieldset disabled={disabled} className="space-y-5 rounded-xl border border-orange-200 bg-orange-50/30 p-3 disabled:opacity-60">
      <legend className="px-1 text-sm font-bold text-gray-900">출고지 · 옵션 · 추가 구성상품</legend>
      <div>
        <label htmlFor="product-supplier" className="mb-1 block text-xs font-semibold text-gray-700">거래처(수입원) <span className="text-red-500">*</span></label>
        <select id="product-supplier" value={value.supplierId} onChange={e => onChange({ ...value, supplierId: e.target.value })} className={inputClass}>
          <option value="">거래처 선택</option>
          {value.supplierId && !supplier && <option value={value.supplierId}>기존 거래처 (변경 필요)</option>}
          {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <p className="mt-1 text-xs leading-relaxed text-gray-500">{supplier ? `${supplier.name} 상품 합계 ${supplier.free_shipping_threshold.toLocaleString()}원 이상 무료배송 · 미만 ${supplier.shipping_fee.toLocaleString()}원` : '같은 거래처의 상품과 추가 구성상품 금액을 합산합니다.'}</p>
      </div>
      <section aria-labelledby="admin-option-heading" className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 id="admin-option-heading" className="text-sm font-bold text-gray-800">필수 옵션</h3>
          <button type="button" disabled={value.options.length >= 200} onClick={() => onChange({ ...value, options: [...value.options, { key: crypto.randomUUID(), option_name: '컬러', option_value: '', additional_price: '0', stock: '0', is_active: true }] })} className="rounded-lg border border-orange-200 bg-white px-3 py-2 text-xs font-bold text-orange-700 disabled:opacity-40">+ 옵션 추가</button>
        </div>
        <p className="text-xs leading-relaxed text-gray-500">각 행은 구매 가능한 하나의 옵션입니다. 추가금은 상품 기본 가격에 더해집니다.</p>
        {value.options.length === 0 && <p className="rounded-lg bg-white p-3 text-xs text-gray-500">옵션 없이 판매하는 상품입니다.</p>}
        {value.options.map((o, index) => (
          <div key={o.key} className="space-y-2 rounded-xl border border-gray-200 bg-white p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-600">옵션 {index + 1}</span>
              {o.id ? <label className="flex items-center gap-1 text-xs text-gray-600"><input type="checkbox" checked={o.is_active} onChange={e => onChange({ ...value, options: value.options.map(item => item.key === o.key ? { ...item, is_active: e.target.checked } : item) })} /> 판매 중</label> : <button type="button" aria-label={`옵션 ${index + 1} 삭제`} onClick={() => onChange({ ...value, options: value.options.filter(item => item.key !== o.key) })} className="text-xs font-bold text-red-600">삭제</button>}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(['option_name', 'option_value', 'additional_price', 'stock'] as const).map(key => {
                const numeric = key === 'additional_price' || key === 'stock'
                const label = { option_name: '옵션명', option_value: '옵션값', additional_price: '추가금 (원)', stock: '판매 가능 재고' }[key]
                return <label key={key} className="min-w-0 text-xs text-gray-600">{label}<input aria-label={`옵션 ${index + 1} ${label}`} type={numeric ? 'number' : 'text'} min={numeric ? 0 : undefined} step={numeric ? 1 : undefined} maxLength={numeric ? undefined : 200} value={o[key]} onChange={e => onChange({ ...value, options: value.options.map(item => item.key === o.key ? { ...item, [key]: e.target.value } : item) })} className={`${inputClass} mt-1`} /></label>
              })}
            </div>
            {!o.is_active && <p className="text-xs text-gray-500">판매 중지 · 기존 주문의 옵션 정보는 보존됩니다.</p>}
          </div>
        ))}
      </section>
      <section aria-labelledby="admin-addon-heading" className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 id="admin-addon-heading" className="text-sm font-bold text-gray-800">추가 구성상품</h3>
          <button type="button" disabled={value.addons.length >= 200} onClick={() => onChange({ ...value, addons: [...value.addons, { key: crypto.randomUUID(), addon_name: '', price: '0', stock: '0', is_active: true }] })} className="rounded-lg border border-orange-200 bg-white px-3 py-2 text-xs font-bold text-orange-700 disabled:opacity-40">+ 추가상품 추가</button>
        </div>
        <p className="text-xs leading-relaxed text-gray-500">선택 구매 상품입니다. 대표 상품과 같은 거래처의 무료배송 금액에 포함됩니다.</p>
        {value.addons.length === 0 && <p className="rounded-lg bg-white p-3 text-xs text-gray-500">등록된 추가 구성상품이 없습니다.</p>}
        {value.addons.map((a, index) => (
          <div key={a.key} className="space-y-2 rounded-xl border border-gray-200 bg-white p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-600">추가상품 {index + 1}</span>
              {a.id ? <label className="flex items-center gap-1 text-xs text-gray-600"><input type="checkbox" checked={a.is_active} onChange={e => onChange({ ...value, addons: value.addons.map(item => item.key === a.key ? { ...item, is_active: e.target.checked } : item) })} /> 판매 중</label> : <button type="button" aria-label={`추가상품 ${index + 1} 삭제`} onClick={() => onChange({ ...value, addons: value.addons.filter(item => item.key !== a.key) })} className="text-xs font-bold text-red-600">삭제</button>}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(['addon_name', 'price', 'stock'] as const).map(key => {
                const label = { addon_name: '추가상품명', price: '가격 (원)', stock: '판매 가능 재고' }[key]
                return <label key={key} className={`min-w-0 text-xs text-gray-600 ${key === 'addon_name' ? 'col-span-2' : ''}`}>{label}<input aria-label={`추가상품 ${index + 1} ${label}`} type={key === 'addon_name' ? 'text' : 'number'} min={key === 'addon_name' ? undefined : 0} step={1} maxLength={key === 'addon_name' ? 200 : undefined} value={a[key]} onChange={e => onChange({ ...value, addons: value.addons.map(item => item.key === a.key ? { ...item, [key]: e.target.value } : item) })} className={`${inputClass} mt-1`} /></label>
              })}
            </div>
          </div>
        ))}
      </section>
    </fieldset>
  )
}

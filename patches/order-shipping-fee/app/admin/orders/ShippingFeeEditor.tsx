'use client'
import { MAX_MANUAL_SHIPPING_FEE, shippingFeeKey, type ShippingGroup } from '@/lib/shipping-quote'

/** 관리자 직접 주문: 이 주문에만 적용할 배송처별 배송비. 비워두면 배송처 기본 배송비. */
export default function ShippingFeeEditor({ groups, values, onChange }: {
  groups: ShippingGroup[]; values: Record<string, string>; onChange: (key: string, value: string) => void
}) {
  return <section aria-label="배송처별 배송비 설정" data-shipping-fee-editor className="space-y-3 rounded-2xl border border-orange-200 bg-white p-4">
    <div>
      <h3 className="text-sm font-extrabold text-gray-800">배송처별 배송비 설정</h3>
      <p className="mt-1 text-xs text-gray-600">이 주문에만 적용됩니다. 비워두면 기본 배송비로 계산합니다.</p>
    </div>
    {groups.map(group => {
      const key = shippingFeeKey(group), value = values[key] ?? ''
      return <div key={key} className="flex flex-wrap items-center gap-2 text-sm">
        <span className="min-w-[8rem] flex-1 break-words font-semibold">{group.supplierName}<span className="block text-xs font-normal text-gray-500">기본 {group.shippingFee ? `${group.shippingFee.toLocaleString()}원` : '무료'}</span></span>
        <label className="flex items-center gap-1"><input type="text" inputMode="numeric" autoComplete="off" aria-label={`${group.supplierName} 배송비`} value={value} placeholder={String(group.shippingFee)}
          onKeyDown={e => { if (e.key === 'Enter') e.preventDefault() }}
          onChange={e => { const digits = e.target.value.normalize('NFKC').replace(/\D/g, '').slice(0, 9); onChange(key, digits ? String(Math.min(MAX_MANUAL_SHIPPING_FEE, Number(digits))) : '') }}
          className={`w-24 rounded-lg border px-2 py-2 text-right ${value === '' ? 'border-gray-300' : 'border-orange-400 bg-orange-50 font-bold'}`} />원</label>
        <button type="button" onClick={() => onChange(key, '0')} className="rounded-lg border border-green-200 px-2 py-2 text-xs font-bold text-green-700">무료</button>
        <button type="button" disabled={value === ''} onClick={() => onChange(key, '')} className="rounded-lg border px-2 py-2 text-xs font-bold text-gray-600 disabled:opacity-40">기본값</button>
      </div>
    })}
  </section>
}

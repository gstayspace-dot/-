'use client'
import { useEffect, useState } from 'react'
import type { RefObject } from 'react'
import type { Quote } from '@/lib/commerce/types'
import type { CheckoutForm, CommerceConfig } from '@/lib/commerce/checkout'
import AddressSearchInput from '@/app/components/AddressSearchInput'
import { PriceSummary, OrderLines } from './OrderSummary'
import TossPaymentMethods, { type TossPaymentHandle } from './TossPaymentMethods'

export default function CommerceCheckout({ form, onChange, quote, config, busy, locked, onSubmit, sdk, onSdkReady, canSubmit }: { form: CheckoutForm; onChange: (form: CheckoutForm) => void; quote: Quote; config: CommerceConfig; busy: boolean; locked: boolean; onSubmit: () => void; sdk: RefObject<TossPaymentHandle>; onSdkReady: (ready: boolean) => void; canSubmit: boolean }) {
  const [consent, setConsent] = useState(false)
  useEffect(() => { setConsent(false) }, [quote.total, form.paymentMethod])
  return <div className="space-y-5">
    <OrderLines quote={quote} /><PriceSummary quote={quote} />
    <fieldset disabled={busy || locked} className="space-y-4">
      <legend className="mb-3 text-base font-bold">수령인 정보</legend>
      <label className="block text-sm font-semibold">수령인 이름<input autoComplete="name" value={form.customerName} maxLength={200} onChange={e => onChange({ ...form, customerName: e.target.value })} className="mt-1 w-full rounded-xl border border-gray-300 px-3 py-3 font-normal disabled:bg-gray-50" /></label>
      <label className="block text-sm font-semibold">연락처<input type="tel" autoComplete="tel" value={form.customerPhone} maxLength={30} onChange={e => onChange({ ...form, customerPhone: e.target.value })} className="mt-1 w-full rounded-xl border border-gray-300 px-3 py-3 font-normal disabled:bg-gray-50" /></label>
      <div><p className="mb-1 text-sm font-semibold">배송 주소</p><AddressSearchInput value={form.customerAddress} onChange={customerAddress => onChange({ ...form, customerAddress })} /></div>
      <label className="block text-sm font-semibold">배송 요청사항<textarea value={form.customerRequest} maxLength={2000} onChange={e => onChange({ ...form, customerRequest: e.target.value })} rows={2} className="mt-1 w-full rounded-xl border border-gray-300 px-3 py-3 font-normal disabled:bg-gray-50" /></label>
      <div className="space-y-2"><p className="text-sm font-bold">결제 방식</p><div className="grid grid-cols-2 gap-2">{(['bank', 'card'] as const).map(method => <label key={method} className={`flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm ${form.paymentMethod === method ? 'border-orange-400 bg-orange-50' : 'border-gray-200'}`}><input type="radio" name="commerce-payment" value={method} checked={form.paymentMethod === method} disabled={method === 'card' && !config.tossEnabled} onChange={() => onChange({ ...form, paymentMethod: method })} />{method === 'bank' ? '계좌이체' : '카드·간편결제'}</label>)}</div>{!config.tossEnabled && <p className="text-xs text-gray-500">카드 결제는 준비 중입니다.</p>}</div>
    </fieldset>
    {form.paymentMethod === 'card' && config.tossEnabled && <TossPaymentMethods ref={sdk} clientKey={config.clientKey!} variantKey={config.variantKey!} amount={quote.total} onReady={onSdkReady} />}
    <label className="flex items-start gap-2 rounded-xl bg-gray-50 p-3 text-xs leading-relaxed"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} disabled={busy} className="mt-1 h-4 w-4 shrink-0 accent-orange-600" /><span>주문 상품·옵션·출고지별 배송비를 확인했으며 주문 처리에 필요한 <a href="/policy/privacy" target="_blank" rel="noreferrer" className="font-bold underline">개인정보 수집·이용</a> 및 <a href="/policy/terms" target="_blank" rel="noreferrer" className="font-bold underline">이용약관</a>에 동의합니다.</span></label>
    <button type="button" onClick={onSubmit} disabled={busy || !canSubmit || !consent || (form.paymentMethod === 'card' && !config.tossEnabled)} className="w-full rounded-2xl bg-orange-600 py-4 text-sm font-bold text-white disabled:opacity-40">{busy ? '주문 확인 중...' : form.paymentMethod === 'card' ? `${locked ? '같은 주문 결제 이어가기' : '통합 결제하기'} · ${quote.total.toLocaleString()}원` : `입금 주문 접수 · ${quote.total.toLocaleString()}원`}</button>
  </div>
}

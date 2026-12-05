'use client'
export type CashReceiptInput = { requested: boolean; purpose: 'income' | 'expense'; identifier: string }
export default function CashReceiptFields({ value, onChange, ready, payapp }: { value: CashReceiptInput; onChange: (value: CashReceiptInput) => void; ready: boolean; payapp: boolean }) {
  return <fieldset className="rounded-xl border border-gray-200 p-4 space-y-3">
    <legend className="px-1 text-sm font-bold text-gray-800">현금영수증</legend>
    <div className="flex gap-5 text-sm">
      <label className="flex items-center gap-2"><input type="radio" name="receipt-request" checked={!value.requested} onChange={() => onChange({ ...value, requested: false })} />미신청</label>
      <label className={`flex items-center gap-2 ${!ready ? 'text-gray-400' : ''}`}><input type="radio" name="receipt-request" disabled={!ready} checked={value.requested} onChange={() => onChange({ ...value, requested: true })} />신청</label>
    </div>
    {!ready && <p className="text-xs text-gray-500">현금영수증 발급 설정을 준비 중입니다.</p>}
    {ready && payapp && <p className="text-xs text-gray-500">현금성 결제 금액에만 발급됩니다. 카드 결제는 발급 대상이 아닙니다.</p>}
    {value.requested && <>
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2"><input type="radio" name="receipt-purpose" checked={value.purpose === 'income'} onChange={() => onChange({ requested: true, purpose: 'income', identifier: '' })} />소득공제용</label>
        <label className="flex items-center gap-2"><input type="radio" name="receipt-purpose" checked={value.purpose === 'expense'} onChange={() => onChange({ requested: true, purpose: 'expense', identifier: '' })} />지출증빙용</label>
      </div>
      <label className="block text-xs font-bold text-gray-600">{value.purpose === 'income' ? '휴대폰번호 11자리' : '사업자등록번호 10자리'}
        <input type="text" inputMode="numeric" autoComplete="off" maxLength={value.purpose === 'income' ? 11 : 10} value={value.identifier} onChange={event => onChange({ ...value, identifier: event.target.value.replace(/\D/g,'') })} placeholder={value.purpose === 'income' ? '01012345678' : '사업자등록번호'} className="mt-2 w-full rounded-xl border border-gray-200 px-3 py-3 text-sm font-normal" />
      </label>
      <p className="text-xs text-gray-500">입력한 번호는 현금영수증 발급에 사용됩니다. 입금·결제 확인 후 발급 결과를 주문에 기록합니다.</p>
    </>}
  </fieldset>
}

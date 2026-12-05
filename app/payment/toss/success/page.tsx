import { Suspense } from 'react'
import SuccessClient from './SuccessClient'

export default function TossSuccessPage({
}: {
  searchParams: Record<string, string | string[] | undefined>
}) {
  return (
    <div className="min-h-screen-safe bg-gradient-to-b from-emerald-50 via-white to-gray-50 flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-lg rounded-[2rem] border border-emerald-100 bg-white shadow-xl shadow-emerald-100/60 overflow-hidden">
        <div className="bg-gradient-to-r from-emerald-500 to-green-500 px-6 py-6 text-white">
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-white/80">Toss Payments</p>
          <h1 className="text-2xl font-black mt-2">결제 결과</h1>
          <p className="mt-2 text-sm text-white/85">
            주문 내역과 결제 결과를 확인해 주세요.
          </p>
        </div>

        <div className="p-6">
          <Suspense fallback={<div className="text-sm text-gray-500">결제 정보를 불러오는 중입니다...</div>}>
            <SuccessClient />
          </Suspense>
        </div>
      </div>
    </div>
  )
}

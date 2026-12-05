import { Suspense } from 'react'
import PayappResult from './PayappResult'
export const metadata = { referrer: 'no-referrer' as const }
export default function Page() {
  return <Suspense fallback={<p className="p-8 text-center">결제 확인 중...</p>}><PayappResult /></Suspense>
}

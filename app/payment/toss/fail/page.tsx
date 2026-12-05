import FailRecovery from './FailRecovery'
type Params = Record<string, string | string[] | undefined>
const first = (v: string | string[] | undefined) => Array.isArray(v) ? v[0] ?? '' : v ?? ''
export default function TossFailPage({ searchParams }: { searchParams: Params }) {
  const message = first(searchParams.message), orderId = first(searchParams.orderId) || first(searchParams.checkoutOrderId)
  return <main className="mx-auto min-h-screen-safe max-w-lg space-y-5 bg-white p-5"><h1 className="text-xl font-bold">결제가 완료되지 않았습니다</h1><p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{message || '결제가 중단되었습니다. 내용을 확인한 뒤 다시 시도해 주세요.'}</p><FailRecovery orderId={orderId} /></main>
}

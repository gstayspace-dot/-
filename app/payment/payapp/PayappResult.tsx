'use client'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { clearCart } from '@/lib/cart-store'
export default function PayappResult() {
  const params = useSearchParams()
  const id = params.get('id') ?? ''
  const token = params.get('token') ?? ''
  const [message, setMessage] = useState('페이앱 결제 결과를 확인하고 있습니다.')
  const [paid, setPaid] = useState(false)
  useEffect(() => {
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    let attempts = 0
    async function check() {
      try {
        const response = await fetch(`/api/payapp/status?id=${encodeURIComponent(id)}&token=${encodeURIComponent(token)}`, { cache: 'no-store' })
        const data = await response.json()
        if (stopped) return
        if (!response.ok) { setMessage(data.error ?? '결제 확인에 실패했습니다.'); return }
        if (data.paid) {
          const pending = sessionStorage.getItem('living_payapp_pending')
          if (pending) {
            const saved = JSON.parse(pending)
            if (saved.id === id) {
              if (localStorage.getItem('tlc_cart_v1') === saved.cartSnapshot) clearCart()
              sessionStorage.removeItem('living_payapp_pending')
            }
          }
          setPaid(true)
          setMessage('결제가 완료되었습니다. 주문 내역에서 확인하실 수 있습니다.')
          return
        }
        if (['결제취소', '환불확인필요', '결제요청실패'].includes(data.status)) { setMessage(`주문 상태: ${data.status}. 주문 내역을 확인해주세요.`); return }
        if (++attempts >= 20) { setMessage('결제 완료 통보를 기다리고 있습니다. 잠시 후 주문 내역을 확인해주세요.'); return }
        timer = setTimeout(check, 3000)
      } catch { if (!stopped) setMessage('결제 확인 연결에 실패했습니다. 주문 내역을 확인해주세요.') }
    }
    void check()
    return () => { stopped = true; clearTimeout(timer) }
  }, [id, token])
  return <main className="min-h-screen bg-gray-50 flex justify-center p-6"><section className="bg-white rounded-2xl p-6 max-w-md w-full h-fit mt-12 space-y-5"><h1 className="text-2xl font-black">{paid ? '결제 완료' : '페이앱 결제 확인'}</h1><p className="text-gray-600">{message}</p><div className="flex gap-3"><a className="bg-orange-500 text-white rounded-xl px-4 py-3 font-bold" href="/my-orders">내 주문 확인</a><a className="border rounded-xl px-4 py-3" href="/">쇼핑 계속하기</a></div></section></main>
}

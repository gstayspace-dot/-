import { getTossSecretKey } from '@/lib/toss'
import { marketingEnabled, recordMarketingPayment } from './server'
// A repeated success page is not payment evidence: query the gateway again.
export async function recoverTossMarketing(orderId: string, paymentKey: string, amount: number) {
  if (!marketingEnabled()) return
  try {
    const secret = getTossSecretKey()
    if (!secret) return
    const response = await fetch('https://api.tosspayments.com/v1/payments/' + encodeURIComponent(paymentKey), { headers: { Authorization: 'Basic ' + Buffer.from(secret + ':').toString('base64') }, signal: AbortSignal.timeout(3000), cache: 'no-store' })
    if (!response.ok) return
    const payment = await response.json()
    if (payment.status === 'DONE' && payment.orderId === orderId && payment.paymentKey === paymentKey && payment.totalAmount === amount) await recordMarketingPayment(orderId, 'toss', amount)
  } catch { /* Preserve the existing successful payment response. */ }
}

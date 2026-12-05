import 'server-only'
import { randomUUID } from 'node:crypto'
import { CommerceError } from '../commerce/errors'
import { integer, text, uuid } from '../commerce/validation'
import { getTossSecretKey } from '../toss'
import { transaction } from './db'
import { commerceLock } from './catalog'
import { audit, authorizeOrder, loadOrder, publicOrder, type CommerceOrder } from './orders'

export async function confirmOrderPayment(request: Request, input: Record<string, unknown>) {
  const orderId = uuid(input.orderId)
  const paymentKey = text(input.paymentKey, '결제 키', 200)
  const amount = integer(input.amount, '결제금액', 1)
  const secret = getTossSecretKey()
  if (!secret) throw new CommerceError('TOSS_NOT_CONFIGURED', 'PG 서버 설정이 필요합니다.', 503)
  const pending = await transaction(async client => {
    await commerceLock(client)
    const order = await loadOrder(client, orderId, true)
    authorizeOrder(order, request)
    if (order.payment_key === paymentKey && order.payment_amount === amount) return { order, done: true }
    if (order.total_price !== amount || order.payment_method !== 'card' || order.inventory_state !== 'reserved' || order.deleted_at) throw new CommerceError('PAYMENT_CONFLICT', '결제 대상 주문과 금액을 확인해 주세요.', 409)
    if (order.payment_attempt_key && order.payment_attempt_key !== paymentKey) throw new CommerceError('PAYMENT_KEY_CONFLICT', '다른 결제 요청을 확인 중입니다.', 409)
    if (!order.payment_attempt_key && new Date(order.expires_at).getTime() <= Date.now()) throw new CommerceError('ORDER_EXPIRED', '주문 결제 시간이 만료되었습니다.', 409)
    if (!['pending', 'confirming', 'payment_review'].includes(order.payment_status)) throw new CommerceError('PAYMENT_STATE_CONFLICT', '결제 상태를 확인해 주세요.', 409)
    if (!order.payment_attempt_key) {
      const updated = (await client.query<CommerceOrder>("UPDATE public.orders SET payment_status='confirming',payment_attempt_key=$2,payment_locked_at=now(),version=version+1 WHERE id=$1 RETURNING *", [order.id, paymentKey])).rows[0]
      await audit(client, order.id, updated.version, 'payment', publicOrder(order), { event: 'payment_started' })
      return { order: updated, done: false }
    }
    return { order, done: false }
  })
  if (pending.done) return { ok: true, orderId, amount, status: pending.order.status }

  const authorization = `Basic ${Buffer.from(`${secret}:`).toString('base64')}`
  try {
    // The persisted paymentKey determines a stable idempotency key across retries.
    // GET on retries also recovers approval that succeeded before a DB/network failure.
    let payment: Record<string, unknown> | undefined
    if (pending.order.payment_status === 'payment_review' || pending.order.payment_status === 'confirming') {
      const lookup = await fetch(`https://api.tosspayments.com/v1/payments/${encodeURIComponent(paymentKey)}`, { headers: { Authorization: authorization }, signal: AbortSignal.timeout(15000) })
      if (lookup.ok) {
        const found = await lookup.json() as Record<string, unknown>
        if (found.status === 'DONE') payment = found
      }
    }
    if (!payment) {
      const response = await fetch('https://api.tosspayments.com/v1/payments/confirm', {
        method: 'POST', headers: { Authorization: authorization, 'Content-Type': 'application/json', 'Idempotency-Key': `commerce-${orderId}-${pending.order.payment_locked_at ? new Date(pending.order.payment_locked_at).getTime() : randomUUID()}` },
        body: JSON.stringify({ orderId, paymentKey, amount }), signal: AbortSignal.timeout(20000),
      })
      if (!response.ok) throw new CommerceError('PG_REQUIRES_REVIEW', 'PG 결과를 확인 중입니다. 같은 결제 요청으로 다시 확인해 주세요.', 502)
      payment = await response.json() as Record<string, unknown>
    }
    if (payment.orderId !== orderId || payment.paymentKey !== paymentKey || payment.totalAmount !== amount || payment.status !== 'DONE') throw new CommerceError('PG_RESULT_MISMATCH', 'PG 승인 결과를 확인해야 합니다.', 409)
    return await transaction(async client => {
      await commerceLock(client)
      const order = await loadOrder(client, orderId, true)
      if (order.payment_key === paymentKey && order.payment_amount === amount) return { ok: true, orderId, amount, status: order.status }
      if (order.total_price !== amount || order.payment_attempt_key !== paymentKey || order.inventory_state !== 'reserved') throw new CommerceError('PAYMENT_FINALIZE_CONFLICT', 'PG 승인 후 주문 상태 확인이 필요합니다.', 409)
      const updated = (await client.query<CommerceOrder>("UPDATE public.orders SET payment_key=$2,payment_amount=$3,payment_confirmed_at=now(),payment_status='paid',inventory_state='committed',status='결제완료',version=version+1 WHERE id=$1 RETURNING *", [orderId, paymentKey, amount])).rows[0]
      await audit(client, orderId, updated.version, 'payment', publicOrder(order), { order: publicOrder(updated), providerMethod: payment!.method })
      return { ok: true, orderId, amount, status: updated.status }
    })
  } catch (error) {
    await transaction(async client => {
      await commerceLock(client)
      const order = await loadOrder(client, orderId, true)
      if (order.payment_status !== 'paid') {
        await client.query("UPDATE public.orders SET payment_status='payment_review',version=version+1 WHERE id=$1", [orderId])
        await audit(client, orderId, order.version + 1, 'payment', null, { event: 'payment_requires_review' })
      }
    })
    if (error instanceof CommerceError) throw error
    throw new CommerceError('PG_REQUIRES_REVIEW', 'PG 응답을 확인하지 못했습니다. 재고는 유지되며 같은 결제로 다시 확인할 수 있습니다.', 502)
  }
}

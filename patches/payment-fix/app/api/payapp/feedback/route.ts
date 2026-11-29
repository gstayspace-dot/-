import { recordMarketingPayment } from '@/lib/marketing/server'
import { callbackCash, cancelReceipt, issueReceipt, receiptSummary } from '@/lib/cash-receipt'
import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabaseClient'
import { payappConfig, payappToken, secureEqual, payappMethod } from '@/lib/payapp'
export const runtime = 'nodejs'
export async function POST(request: Request) {
  const config = payappConfig()
  const reply = (text: string, status = 200) => new NextResponse(text, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } })
  // Continue accepting legitimate callbacks when new payments are disabled.
  if (!config.userid || !config.linkkey || !config.linkval) return reply('NOT_CONFIGURED', 503)
  let form: FormData
  try { form = await request.formData() } catch { return reply('INVALID', 400) }
  const get = (key: string) => typeof form.get(key) === 'string' ? String(form.get(key)) : ''
  if (!secureEqual(get('userid'), config.userid) || !secureEqual(get('linkkey'), config.linkkey) || !secureEqual(get('linkval'), config.linkval)) return reply('UNAUTHORIZED', 401)
  const id = get('var1')
  const mulNo = get('orig_mul_no') || get('mul_no')
  const state = get('pay_state')
  if (!/^[0-9a-f-]{36}$/i.test(id) || !/^\d+$/.test(mulNo) || !['1', '4', '8', '32', '9', '64', '10', '70', '71'].includes(state)) return reply('INVALID', 400)
  const { data: order, error } = await supabase.from('orders').select('id,total_price,status,payment_key,payment_amount,payment_confirmed_at').eq('id', id).maybeSingle()
  if (error) return reply('RETRY', 500)
  if (!order) return reply('NOT_FOUND', 404)
  const paymentTotal = order.payment_amount ?? order.total_price
  const partial = state === '70' || state === '71'
  const price = get(partial ? 'orig_price' : 'price')
  if (!/^\d+$/.test(price) || Number(price) !== paymentTotal || order.total_price !== paymentTotal || !secureEqual(get('var2'), payappToken('payment', id, paymentTotal))) return reply('MISMATCH', 409)
  const paymentKey = `payapp:${mulNo}`
  if (order.payment_key && order.payment_key !== paymentKey) return reply('MISMATCH', 409)
  if (['1', '10'].includes(state)) return reply('SUCCESS')
  const receiptOrder = order
  async function processReceipt() {
    if (state === '4' && receiptOrder.payment_confirmed_at && !['결제취소','환불확인필요'].includes(receiptOrder.status)) await recordMarketingPayment(id, 'payapp', paymentTotal)
    else if (['8','32','9','64','70','71'].includes(state)) await recordMarketingPayment(id, 'payapp', paymentTotal, partial ? 'review' : 'cancelled')
    const receipt = await receiptSummary(id)
    if (!receipt?.requested) return
    if (state === '4' && !['결제취소','환불확인필요'].includes(receiptOrder.status)) {
      const cash = await callbackCash(get, paymentTotal)
      await issueReceipt(id, cash, payappMethod(get('pay_type')))
    } else if (['8','32','9','64','70','71'].includes(state)) await cancelReceipt(id, partial)
  }
  // Late or repeated approval must never revert cancellation/refund or delivery.
  if (state === '4' && (order.payment_confirmed_at || ['결제취소', '환불확인필요'].includes(order.status))) {
    try { await processReceipt() } catch { return reply('RETRY',500) }
    return reply('SUCCESS')
  }
  const cancelled = ['8', '32', '9', '64'].includes(state)
  const status = partial ? '환불확인필요' : cancelled ? '결제취소' : '결제완료'
  if (order.status === status && order.payment_key === paymentKey) {
    try { await processReceipt() } catch { return reply('RETRY',500) }
    return reply('SUCCESS')
  }
  const update = { status, payment_key: paymentKey, payment_method: payappMethod(get('pay_type')), payment_amount: paymentTotal, ...(state === '4' ? { payment_confirmed_at: new Date().toISOString() } : {}) }
  let query = supabase.from('orders').update(update).eq('id', id).eq('status', order.status)
  query = order.payment_key ? query.eq('payment_key', paymentKey) : query.is('payment_key', null)
  const { data: saved, error: saveError } = await query.select('id')
  if (saveError || !saved?.length) return reply('RETRY', 500)
  if (state === '4') await recordMarketingPayment(id, 'payapp', paymentTotal)
  try { await processReceipt() } catch { return reply('RETRY',500) }
  return reply('SUCCESS')
}

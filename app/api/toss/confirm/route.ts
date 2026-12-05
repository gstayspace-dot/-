import { database } from '@/lib/server/db'
import { endpoint, body as readBody } from '@/lib/server/http'
import { confirmOrderPayment } from '@/lib/server/payments'
import { uuid } from '@/lib/commerce/validation'
import { recoverTossMarketing } from '@/lib/marketing/toss-evidence'
import { recordMarketingPayment } from '@/lib/marketing/server'
import { NextResponse } from 'next/server'
import { sendSms, smsConfigured, ADMIN_PHONE } from '@/lib/sms'
import { supabase, type DbOrder, type DbOrderItem } from '@/lib/supabaseClient'
import { getTossSecretKey } from '@/lib/toss'
import { BUSINESS_INFO } from '@/lib/business-info'

export const runtime = 'nodejs'

type ConfirmBody = {
  paymentKey?: string
  orderId?: string
  amount?: number
}

function money(value: number) {
  return `${value.toLocaleString('ko-KR')}원`
}

function shortOrderId(id: string) {
  return id.slice(0, 8).toUpperCase()
}

function buildCustomerMessage(order: Pick<DbOrder, 'id' | 'customer_name' | 'total_price' | 'status'>, items: DbOrderItem[]) {
  const lines = items.length > 0
    ? items.map(item => `- ${item.product_name} ${item.quantity}개 (${money(item.price * item.quantity)})`)
    : ['- 주문 상품 없음']

  return [
    `[${BUSINESS_INFO.shortName}] 카드결제가 완료되었습니다.`,
    '',
    `주문번호: #${shortOrderId(order.id)}`,
    `주문자: ${order.customer_name}`,
    '',
    '[주문 상품]',
    ...lines,
    '',
    `결제금액: ${money(order.total_price)}`,
    `상태: ${order.status}`,
    '감사합니다.',
  ].join('\n')
}

export async function POST(request: Request) {
  if (process.env.COMMERCE_V2_ENABLED === 'true') {
    let input: Record<string, unknown> | undefined
    const checked = await endpoint(async () => {
      input = await readBody(request.clone())
      return (await database().query('SELECT commerce_version FROM public.orders WHERE id=$1', [uuid(input.orderId)])).rows[0]?.commerce_version === 2
    })
    if (!checked.ok) return checked
    if (await checked.json() === true) return endpoint(() => confirmOrderPayment(request, input!))
  }
  const secretKey = getTossSecretKey()
  if (!secretKey) {
    return NextResponse.json({ error: 'Toss secret key is not configured.' }, { status: 500 })
  }

  let body: ConfirmBody
  try {
    body = await request.json() as ConfirmBody
  } catch {
    return NextResponse.json({ error: '잘못된 요청 형식입니다.' }, { status: 400 })
  }

  const paymentKey = typeof body.paymentKey === 'string' ? body.paymentKey.trim() : ''
  const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : ''
  const amount = Number(body.amount)

  if (!paymentKey || !orderId || !Number.isInteger(amount) || amount <= 0) {
    return NextResponse.json({ error: 'paymentKey, orderId, amount를 확인해 주세요.' }, { status: 400 })
  }

  const { data: orderRow, error: orderError } = await supabase
    .from('orders')
    .select('*')
    .eq('id', orderId)
    .maybeSingle()

  if (orderError) {
    console.error('Failed to load order for toss confirm', orderError)
    return NextResponse.json({ error: '주문 조회에 실패했습니다.' }, { status: 500 })
  }

  if (!orderRow) {
    return NextResponse.json({ error: '주문을 찾을 수 없습니다.' }, { status: 404 })
  }

  const order = orderRow as DbOrder
  if ((order.payment_confirmed_at && order.payment_key ? order.payment_amount ?? order.total_price : order.total_price) !== amount) {
    return NextResponse.json({ error: '주문 금액이 일치하지 않습니다.' }, { status: 409 })
  }

  if ((order.payment_confirmed_at || order.status === '결제완료') && order.payment_key === paymentKey) {
    await recoverTossMarketing(orderId, paymentKey, amount)
    return NextResponse.json({ ok: true, orderId, status: order.status, paymentKey })
  }

  const auth = Buffer.from(`${secretKey}:`).toString('base64')
  const confirmRes = await fetch('https://api.tosspayments.com/v1/payments/confirm', {
    method: 'POST',
    headers: {
      'Authorization': `Basic ${auth}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      paymentKey,
      orderId,
      amount,
    }),
  })

  const confirmData = await confirmRes.json()
  if (!confirmRes.ok) {
    console.error('Toss confirm failed', confirmData)
    const message = typeof confirmData?.message === 'string' ? confirmData.message : '결제 승인에 실패했습니다.'
    return NextResponse.json({ error: message, toss: confirmData }, { status: confirmRes.status })
  }

  const { data: itemRows, error: itemError } = await supabase
    .from('order_items')
    .select('*')
    .eq('order_id', orderId)

  if (itemError) {
    console.error('Failed to load order items for toss confirm', itemError)
    return NextResponse.json({ error: '주문 상품 조회에 실패했습니다.' }, { status: 500 })
  }

  const items = (itemRows ?? []) as DbOrderItem[]
  const paymentMethod = typeof confirmData?.method === 'string' ? confirmData.method : 'CARD'

  const { error: updateError } = await supabase
    .from('orders')
    .update({
      status: '결제완료',
      payment_key: paymentKey,
      payment_amount: amount,
      payment_method: paymentMethod,
      payment_confirmed_at: new Date().toISOString(),
    })
    .eq('id', orderId)

  if (updateError) {
    console.error('Failed to update toss payment order', updateError)
    return NextResponse.json({ error: '주문 상태를 저장하지 못했습니다.' }, { status: 500 })
  }

  // Analytics accepts only authoritative DONE evidence; existing payment behavior is preserved.
  if (confirmData?.status === 'DONE' && confirmData?.orderId === orderId && confirmData?.paymentKey === paymentKey && confirmData?.totalAmount === amount) {
    await recordMarketingPayment(orderId, 'toss', amount)
  }

  if (smsConfigured()) {
    const messages = [
      {
        to: order.customer_phone,
        subject: `[${BUSINESS_INFO.shortName}] 결제 완료`,
        text: buildCustomerMessage({
          id: order.id,
          customer_name: order.customer_name,
          total_price: order.total_price,
          status: '결제완료',
        }, items),
      },
    ]

    if (ADMIN_PHONE) {
      messages.push({
        to: ADMIN_PHONE,
        subject: '[관리자] 카드결제 완료',
        text: [
          `[${BUSINESS_INFO.shortName}] 카드결제가 완료되었습니다.`,
          '',
          `주문번호: #${shortOrderId(order.id)}`,
          `주문자: ${order.customer_name}`,
          `연락처: ${order.customer_phone}`,
          '',
          `결제금액: ${money(amount)}`,
          `결제수단: ${paymentMethod}`,
        ].join('\n'),
      })
    }

    sendSms(messages).catch(error => console.error('toss payment sms failed', error))
  }

  return NextResponse.json({
    ok: true,
    orderId,
    paymentKey,
    amount,
    status: '결제완료',
    toss: confirmData,
  })
}

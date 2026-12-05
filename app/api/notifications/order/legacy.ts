import { NextResponse } from 'next/server'
import { sendSms } from '@/lib/sms'
import { sendAdminSms } from '@/lib/kshot'
import { BANK_INFO, BUSINESS_INFO } from '@/lib/business-info'

type OrderNotificationBody = {
  orderId?: string
  customerName?: string
  customerPhone?: string
  customerAddress?: string
  customerRequest?: string
  totalPrice?: number
  paymentMethod?: string
  items?: Array<{
    productName?: string
    quantity?: number
  }>
}

export const dynamic = 'force-dynamic'

function formatPrice(value: unknown): string {
  const price = typeof value === 'number' && Number.isFinite(value) ? value : 0
  return `${price.toLocaleString('ko-KR')}\uC6D0`
}

function buildMessage(body: OrderNotificationBody): string {
  const orderNo = body.orderId ? body.orderId.slice(0, 8).toUpperCase() : '-'
  const items = body.items?.length
    ? body.items.map(item => `- ${item.productName ?? '-'} ${item.quantity ?? 0}\uAC1C`).join('\n')
    : '- \uC8FC\uBB38 \uC0C1\uD488 \uC5C6\uC74C'
  return [
    `[${BUSINESS_INFO.shortName}] \uC8FC\uBB38\uC774 \uC811\uC218\uB418\uC5C8\uC2B5\uB2C8\uB2E4.`,
    '',
    `\uC8FC\uBB38\uBC88\uD638: #${orderNo}`,
    `\uC8FC\uBB38\uC790: ${body.customerName ?? '-'}`,
    `\uC5F0\uB77D\uCC98: ${body.customerPhone ?? '-'}`,
    `\uBC30\uC1A1\uC8FC\uC18C: ${body.customerAddress ?? '-'}`,
    body.customerRequest ? `\uC694\uCCAD: ${body.customerRequest}` : '',
    '',
    '[\uC8FC\uBB38 \uC0C1\uD488]',
    items,
    '',
    `\uACB0\uC81C\uAE08\uC561: ${formatPrice(body.totalPrice)}`,
    `\uACB0\uC81C\uBC29\uBC95: ${body.paymentMethod ?? '-'}`,
    '',
    '[\uC785\uAE08\uACC4\uC88C]',
    `${BANK_INFO.name} ${BANK_INFO.account}`,
    `\uC608\uAE08\uC8FC: ${BANK_INFO.holder}`,
    '\uB2F4\uB2F9\uC790: 010-3332-8459',
    '\uC785\uAE08 \uD655\uC778 \uD6C4 \uBC30\uC1A1 \uC900\uBE44\uAC00 \uC9C4\uD589\uB429\uB2C8\uB2E4. \uAC10\uC0AC\uD569\uB2C8\uB2E4.',
  ].filter(Boolean).join('\n')
}

function buildAdminMessage(body: OrderNotificationBody): string {
  const orderNo = body.orderId ? body.orderId.slice(0, 8).toUpperCase() : '-'
  const items = body.items?.length
    ? body.items.map(item => `- ${item.productName ?? '-'} ${item.quantity ?? 0}\uAC1C`).join('\n')
    : '- \uC8FC\uBB38 \uC0C1\uD488 \uC5C6\uC74C'
  return [
    `[${BUSINESS_INFO.shortName}] \uC2E0\uADDC \uC8FC\uBB38 \uC811\uC218`,
    '',
    `\uC8FC\uBB38\uBC88\uD638: #${orderNo}`,
    `\uC8FC\uBB38\uC790: ${body.customerName ?? '-'}`,
    `\uC5F0\uB77D\uCC98: ${body.customerPhone ?? '-'}`,
    `\uBC30\uC1A1\uC8FC\uC18C: ${body.customerAddress ?? '-'}`,
    body.customerRequest ? `\uC694\uCCAD: ${body.customerRequest}` : '',
    '',
    '[\uC8FC\uBB38 \uC0C1\uD488]',
    items,
    '',
    `\uACB0\uC81C\uAE08\uC561: ${formatPrice(body.totalPrice)}`,
    `\uACB0\uC81C\uBC29\uBC95: ${body.paymentMethod ?? '-'}`,
  ].filter(Boolean).join('\n')
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as OrderNotificationBody
    if (!body.customerPhone?.trim()) {
      return NextResponse.json({ ok: false, message: 'customerPhone is required' }, { status: 400 })
    }

    await Promise.all([
      sendSms([{
        to: body.customerPhone,
        text: buildMessage(body),
        subject: '\uC8FC\uBB38 \uC644\uB8CC',
      }]),
      sendAdminSms(buildAdminMessage(body), {
        title: '\uC0C8 \uC8FC\uBB38 \uC54C\uB9BC',
        templateCode: process.env.KSHOT_ALIMTALK_ORDER_ADMIN_TEMPLATE_CODE,
      }),
    ])
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('order notification failed', error)
    return NextResponse.json(
      { ok: false, message: error instanceof Error ? error.message : 'notification failed' },
      { status: 502 },
    )
  }
}

import { supabase } from '@/lib/supabaseClient'
import { sendAdminSms } from '@/lib/kshot'
import { BUSINESS_INFO } from '@/lib/business-info'

type NoticeOrder = { id: string; customer_name: string | null; customer_phone: string | null; customer_address: string | null; customer_request: string | null; total_price: number | null }
type NoticeItem = { product_name: string | null; quantity: number | null }

const won = (value: number | null | undefined) => `${(typeof value === 'number' && Number.isFinite(value) ? value : 0).toLocaleString('ko-KR')}원`

/** The administrator text for a card order whose PayApp approval was just recorded. */
export function cardPaidAdminMessage(order: NoticeOrder, items: NoticeItem[]): string {
  const lines = items.length ? items.map(item => `- ${item.product_name ?? '-'} ${item.quantity ?? 0}개`).join('\n') : '- 주문 상품 확인 필요'
  return [
    `[${BUSINESS_INFO.shortName}] 신규 주문 (카드결제 완료)`,
    '',
    `주문번호: #${order.id.slice(0, 8).toUpperCase()}`,
    `주문자: ${order.customer_name ?? '-'}`,
    `연락처: ${order.customer_phone ?? '-'}`,
    `배송주소: ${order.customer_address ?? '-'}`,
    order.customer_request ? `요청: ${order.customer_request}` : '',
    '',
    '[주문 상품]',
    lines,
    '',
    `결제금액: ${won(order.total_price)}`,
    '결제방법: 카드결제(페이앱)',
  ].filter(Boolean).join('\n')
}

/**
 * Texts the administrator once, right after an order first becomes 결제완료 through a verified PayApp callback.
 * Never throws and never delays the PayApp reply by more than a few seconds: the payment is already saved.
 */
export async function notifyAdminCardPaid(orderId: string): Promise<void> {
  try {
    const work = (async () => {
      const [{ data: order }, { data: items }] = await Promise.all([
        supabase.from('orders').select('id,customer_name,customer_phone,customer_address,customer_request,total_price').eq('id', orderId).maybeSingle(),
        supabase.from('order_items').select('product_name,quantity').eq('order_id', orderId),
      ])
      if (!order) return
      await sendAdminSms(cardPaidAdminMessage(order as NoticeOrder, (items ?? []) as NoticeItem[]), { title: '새 주문 알림', templateCode: process.env.KSHOT_ALIMTALK_ORDER_ADMIN_TEMPLATE_CODE })
    })()
    await Promise.race([work, new Promise(resolve => setTimeout(resolve, 9000))])
    work.catch(error => console.error('card order admin sms failed', error instanceof Error ? error.message : 'unknown'))
  } catch (error) {
    console.error('card order admin sms failed', error instanceof Error ? error.message : 'unknown')
  }
}

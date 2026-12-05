import type { DbOrder, DbOrderItem } from '../supabaseClient'
import type { Quote, Selection } from './types'

export type AdminOrder = DbOrder & {
  commerce_version?: number; version?: number; recipient_name?: string | null; recipient_phone?: string | null
  recipient_address?: string | null; admin_memo?: string; payment_status?: string; inventory_state?: string
  subtotal?: number | null; shipping_total?: number | null; expires_at?: string | null
}
export type AdminOrderItem = DbOrderItem & { kind?: 'product' | 'addon' | null; parent_item_id?: string | null; option_label?: string; supplier_id?: string; supplier_name?: string; client_line_id?: string; option_id?: string | null; addon_id?: string | null }
export type AdminOrderWithItems = AdminOrder & { items: AdminOrderItem[] }
export type AdminOrderDetail = { order: AdminOrder; quote: Quote; legacy?: boolean }
export type StockChange = { kind: 'product' | 'option' | 'addon'; id: string; label: string; available: number; delta: number; after: number }
export type AdminOrderPreview = { quote: Quote; paymentDifference: number; paymentStatus: string; paidAmount: number; status: string; version: number; stockChanges: StockChange[]; legacy?: boolean }
export type OrderEditForm = { recipientName: string; recipientPhone: string; recipientAddress: string; adminMemo: string; paymentMethod: string; paymentAction: 'keep' | 'pending' | 'paid'; paidAmount: string; status: string }
export const ORDER_STATUSES = ['입금대기', '결제대기', '결제완료', '정산대기', '배송중', '배송완료', '취소'] as const
export const PAYMENT_LABELS: Record<string, string> = { pending: '결제 대기', paid: '결제 완료', confirming: '결제 확인 중', payment_review: '결제 결과 확인 중', additional_payment_required: '추가 결제 필요', refund_required: '환불 정산 필요', cancelled: '취소 완료' }
export function selectionsFromQuote(quote: Quote): Selection[] {
  return quote.items.filter(i => i.kind === 'product').map(i => ({ lineId: i.lineId, productId: i.productId, optionId: i.optionId, quantity: i.quantity, addons: quote.items.filter(a => a.parentLineId === i.lineId).map(a => ({ addonId: a.addonId!, quantity: a.quantity })) }))
}
export function editForm(order: AdminOrder): OrderEditForm {
  return { recipientName: order.recipient_name ?? order.customer_name, recipientPhone: order.recipient_phone ?? order.customer_phone, recipientAddress: order.recipient_address ?? order.customer_address, adminMemo: order.admin_memo ?? '', paymentMethod: order.payment_method ?? '', paymentAction: 'keep', paidAmount: String(order.payment_amount ?? ''), status: order.status }
}
export function buildEditPayload(detail: AdminOrderDetail, form: OrderEditForm, lines: Selection[]) {
  const order = detail.order
  const payload: Record<string, unknown> = { version: order.version ?? 1, recipientName: form.recipientName.trim(), recipientPhone: form.recipientPhone.trim(), recipientAddress: form.recipientAddress.trim(), adminMemo: form.adminMemo }
  if (!payload.recipientName || !payload.recipientPhone || !payload.recipientAddress) throw new Error('수령인, 연락처, 주소를 입력해 주세요.')
  if (form.status !== order.status) payload.status = form.status
  if (form.paymentMethod !== (order.payment_method ?? '')) payload.paymentMethod = form.paymentMethod
  if (form.paymentAction !== 'keep') {
    payload.paymentStatus = form.paymentAction
    if (form.paymentAction === 'paid') {
      if (!/^\d+$/.test(form.paidAmount) || Number(form.paidAmount) <= 0) throw new Error('실제 누적 입금액을 원 단위 정수로 입력해 주세요.')
      payload.paidAmount = Number(form.paidAmount)
    }
  }
  const changed = JSON.stringify(lines) !== JSON.stringify(selectionsFromQuote(detail.quote))
  if (changed) {
    if (detail.legacy) throw new Error('기존 주문의 상품 변경은 재고 이관 확인이 필요합니다.')
    if (form.status === '취소') throw new Error('상품 변경과 주문 취소는 따로 처리해 주세요. 상품 변경을 되돌린 뒤 취소할 수 있습니다.')
    if (!lines.length) throw new Error('상품을 모두 제거하려면 상품 변경을 되돌리고 주문 상태를 취소로 변경해 주세요.')
    payload.items = lines
  }
  return payload
}
export function orderItemLabel(item: AdminOrderItem, items: AdminOrderItem[]): string {
  const label = [item.product_name, item.option_label].filter(Boolean).join(' ')
  if (item.kind !== 'addon') return label
  const parent = items.find(i => i.id === item.parent_item_id)
  return `[추가상품] ${label}${parent ? ` (대표: ${[parent.product_name, parent.option_label].filter(Boolean).join(' ')})` : ''}`
}

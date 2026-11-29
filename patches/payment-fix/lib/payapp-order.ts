type PaymentOrder = { payment_key?: string | null; payment_method?: string | null; customer_request?: string | null }
export function payappFinancialLocked(order: PaymentOrder) {
  return Boolean(order.payment_key?.startsWith('payapp:') || order.payment_method?.startsWith('PAYAPP') || order.customer_request?.startsWith('[페이앱결제]'))
}
export const PAYAPP_FINANCIAL_LOCK_MESSAGE = '페이앱 결제 요청이 발급된 주문은 상품·수량·단가·배송처·총액을 변경할 수 없습니다. 금액 변경이 필요하면 기존 결제 요청을 확인·취소한 뒤 새 주문으로 등록해주세요.'

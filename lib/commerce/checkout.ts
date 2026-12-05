import type { Product } from '../types'
import type { CartItem } from '../cart-store'
import type { Quote, Selection } from './types'
import { calculateQuote } from './pricing'
import { selectedCartItems } from './product-selection'

export type CommerceConfig = { enabled: boolean; checkoutEnabled: boolean; tossEnabled: boolean; clientKey?: string; variantKey?: string }
export type CheckoutForm = { customerName: string; customerPhone: string; customerAddress: string; customerRequest: string; paymentMethod: 'bank' | 'card' }
export type OrderView = { id: string; total_price: number; version: number; status: string; payment_status: string; payment_method: string; inventory_state: string; expires_at: string; recipient_name: string; recipient_phone: string; recipient_address: string; customer_request: string }
export type OrderResult = { order: OrderView; quote: Quote }
export type CheckoutAttempt = { key: string; fingerprint: string; payload: CheckoutForm & { items: Selection[]; expectedTotal: number }; snapshot: CartItem[]; reviewQuote: Quote; result?: OrderResult; accessToken?: string; completed?: boolean; paymentKey?: string }
export const ATTEMPT_KEY = 'living_checkout_attempt_v2'
const ORDER_PREFIX = 'living_order_v2:'
export function readAttempt(): CheckoutAttempt | null {
  try { return JSON.parse(sessionStorage.getItem(ATTEMPT_KEY) ?? 'null') } catch { return null }
}
export function saveAttempt(attempt: CheckoutAttempt) {
  // Must succeed before a server order/payment request is made.
  sessionStorage.setItem(ATTEMPT_KEY, JSON.stringify(attempt))
  if (attempt.result && attempt.accessToken) sessionStorage.setItem(ORDER_PREFIX + attempt.result.order.id, JSON.stringify(attempt))
}
export function readOrderAccess(id: string): CheckoutAttempt | null {
  try { return JSON.parse(sessionStorage.getItem(ORDER_PREFIX + id) ?? 'null') } catch { return null }
}
export function updateOrderAccess(attempt: CheckoutAttempt) {
  if (attempt.result) sessionStorage.setItem(ORDER_PREFIX + attempt.result.order.id, JSON.stringify(attempt))
  if (readAttempt()?.key === attempt.key) sessionStorage.setItem(ATTEMPT_KEY, JSON.stringify(attempt))
}
export function recentOrders(): CheckoutAttempt[] {
  const result: CheckoutAttempt[] = []
  for (let i = 0; i < sessionStorage.length; i++) {
    const key = sessionStorage.key(i)
    if (key?.startsWith(ORDER_PREFIX)) { const order = readOrderAccess(key.slice(ORDER_PREFIX.length)); if (order?.result && order.accessToken) result.push(order) }
  }
  return result.reverse()
}
export function finishAttempt(attempt: CheckoutAttempt) {
  const updated = { ...attempt, completed: true }
  if (updated.result) sessionStorage.setItem(ORDER_PREFIX + updated.result.order.id, JSON.stringify(updated))
  if (readAttempt()?.key === attempt.key) sessionStorage.removeItem(ATTEMPT_KEY)
}
export function resolveCart(items: CartItem[], products: Record<string, Product>) {
  const issues: { item: CartItem; message: string }[] = []
  const valid: CartItem[] = []
  for (const item of items) {
    const product = products[item.productId]
    let message = ''
    const option = product?.options?.find(o => o.id === item.optionId && o.is_active)
    if (!product) message = '상품을 불러오지 못했습니다.'
    else if (!product.supplierId || !product.supplier?.is_active) message = '출고지를 확인 중인 상품입니다.'
    else if ((product.requiresOptions || (product.options?.length ?? 0) > 0) && !option) message = '상품 상세에서 필수 옵션을 다시 선택해 주세요.'
    else if (item.optionId && !option) message = '판매 중지된 옵션입니다.'
    else if ((item.addons ?? []).some(a => !product.addons?.some(p => p.id === a.addonId && p.is_active))) message = '판매 중지된 추가상품이 있습니다.'
    if (message) { issues.push({ item, message }); continue }
    valid.push({ ...item, commerceVersion: 2, supplierId: product.supplierId!, supplierName: product.supplier!.name, productName: product.name, optionId: option?.id ?? null, optionLabel: option ? `[${option.option_name}: ${option.option_value}]` : '', price: product.livePrice + (option?.additional_price ?? 0), imageUrl: product.imageUrl, maxQuantity: option?.stock ?? product.quantity, addons: (item.addons ?? []).map(a => { const addon = product.addons!.find(p => p.id === a.addonId)!; return { ...a, addonName: addon.addon_name, price: addon.price } }) })
  }
  return { valid, issues }
}
export function localQuote(items: CartItem[], products: Record<string, Product>): Quote {
  const suppliers = Object.values(products).flatMap(p => p.supplier ? [p.supplier] : [])
  return calculateQuote(items.flatMap(item => {
    const main = { lineId: item.lineId!, parentLineId: null, kind: 'product' as const, productId: item.productId, optionId: item.optionId ?? null, addonId: null, productName: item.productName, optionLabel: item.optionLabel ?? '', supplierId: item.supplierId!, supplierName: item.supplierName!, price: item.price, quantity: item.quantity, inventoryKind: item.optionId ? 'option' as const : 'product' as const, inventoryId: item.optionId ?? item.productId }
    return [main, ...(item.addons ?? []).map(a => ({ ...main, lineId: `${main.lineId}:addon:${a.addonId}`, parentLineId: main.lineId, kind: 'addon' as const, optionId: null, addonId: a.addonId, productName: a.addonName, optionLabel: '', price: a.price, quantity: a.quantity, inventoryKind: 'addon' as const, inventoryId: a.addonId }))]
  }), suppliers)
}
export function applyQuote(items: CartItem[], products: Record<string, Product>, quote: Quote): CartItem[] {
  return items.map(item => selectedCartItems(products[item.productId], [{ lineId: item.lineId!, productId: item.productId, optionId: item.optionId, quantity: item.quantity, addons: item.addons?.map(a => ({ addonId: a.addonId, quantity: a.quantity })) }], quote)[0])
}

import { CommerceError } from './errors'
import { integer } from './validation'
import type { Quote, QuotedItem, Supplier } from './types'

// Browser-safe calculation. Server callers resolve prices and suppliers from DB first.
export function calculateQuote(items: QuotedItem[], suppliers: Supplier[]): Quote {
  const groups = new Map<string, Quote['shippingGroups'][number]>()
  for (const item of items) {
    integer(item.price, '판매가'); integer(item.quantity, '수량', 1, 9999)
    const supplier = suppliers.find(s => s.id === item.supplierId && s.is_active)
    if (!supplier) throw new CommerceError('SUPPLIER_UNAVAILABLE', '출고지가 미지정되었거나 비활성 상태입니다.', 409)
    integer(supplier.free_shipping_threshold, '무료배송 기준'); integer(supplier.shipping_fee, '배송비')
    const group = groups.get(supplier.id) ?? { supplierId: supplier.id, supplierName: supplier.name, subtotal: 0, threshold: supplier.free_shipping_threshold, shippingFee: 0, remaining: 0 }
    group.subtotal += item.price * item.quantity
    integer(group.subtotal, '출고지 상품 합계')
    groups.set(supplier.id, group)
  }
  const shippingGroups = Array.from(groups.values()).sort((a, b) => a.supplierId.localeCompare(b.supplierId)).map(group => ({ ...group, shippingFee: group.subtotal >= group.threshold ? 0 : suppliers.find(s => s.id === group.supplierId)!.shipping_fee, remaining: Math.max(0, group.threshold - group.subtotal) }))
  const subtotal = shippingGroups.reduce((sum, g) => sum + g.subtotal, 0)
  const shippingTotal = shippingGroups.reduce((sum, g) => sum + g.shippingFee, 0)
  integer(subtotal + shippingTotal, '주문 합계')
  return { items, shippingGroups, subtotal, shippingTotal, total: subtotal + shippingTotal }
}

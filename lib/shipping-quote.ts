import { calculateSupplierShipping, type SupplierShippingPolicy } from './supplier-shipping'

export type ShippingSupplier = SupplierShippingPolicy & { name: string }
export type ShippingItem = { productId: string; supplierId: string | null; price: number; quantity: number }
export type ShippingGroup = {
  supplierId: string | null
  supplierName: string
  productIds: string[]
  subtotal: number
  shippingFee: number
  freeShippingThreshold: number
  remainingForFreeShipping: number
}
export type ShippingQuote = { groups: ShippingGroup[]; subtotal: number; shippingFee: number; total: number }
const DEFAULT_GROUP = '__legacy_default_shipping__'
export const DEFAULT_SHIPPING_NAME = '기본배송'

/** Unassigned legacy products retain the store's existing shared shipping policy. */
export function buildShippingQuote(items: readonly ShippingItem[], suppliers: readonly ShippingSupplier[]): ShippingQuote {
  const policies = [...suppliers, { id: DEFAULT_GROUP, name: DEFAULT_SHIPPING_NAME, free_shipping_threshold: 50000, shipping_fee: 4000 }]
  const calculated = calculateSupplierShipping(items.map(item => ({ ...item, supplier_id: item.supplierId ?? DEFAULT_GROUP })), policies)
  const groups: ShippingGroup[] = calculated.groups.map(group => {
    const supplier = policies.find(supplier => supplier.id === group.supplier_id)!
    return {
      supplierId: group.supplier_id === DEFAULT_GROUP ? null : group.supplier_id,
      supplierName: supplier.name, productIds: Array.from(new Set(group.items.map(item => item.productId))),
      subtotal: group.subtotal, shippingFee: group.shippingFee,
      freeShippingThreshold: supplier.free_shipping_threshold,
      remainingForFreeShipping: Math.max(0, supplier.free_shipping_threshold - group.subtotal),
    }
  })
  const subtotal = groups.reduce((sum, group) => sum + group.subtotal, 0)
  const total = subtotal + calculated.totalShippingFee
  if (!Number.isSafeInteger(total)) throw new Error('주문 금액을 확인해주세요.')
  return { groups, subtotal, shippingFee: calculated.totalShippingFee, total }
}

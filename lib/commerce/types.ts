export type Supplier = {
  id: string; code: string; name: string
  free_shipping_threshold: number; shipping_fee: number; is_active: boolean
}
export type ProductOption = {
  id: string; product_id: string; option_name: string; option_value: string
  additional_price: number; stock: number; is_active: boolean
}
export type ProductAddon = {
  id: string; product_id: string; addon_name: string
  price: number; stock: number; is_active: boolean
}
export type Selection = {
  lineId: string; productId: string; optionId?: string | null; quantity: number
  addons?: { addonId: string; quantity: number }[]
}
export type QuotedItem = {
  lineId: string; parentLineId: string | null; kind: 'product' | 'addon'
  productId: string; optionId: string | null; addonId: string | null
  productName: string; optionLabel: string; supplierId: string; supplierName: string
  price: number; quantity: number
  inventoryKind: 'product' | 'option' | 'addon'; inventoryId: string
}
export type ShippingGroup = {
  supplierId: string; supplierName: string; subtotal: number
  threshold: number; shippingFee: number; remaining: number
}
export type Quote = {
  items: QuotedItem[]; shippingGroups: ShippingGroup[]
  subtotal: number; shippingTotal: number; total: number
}

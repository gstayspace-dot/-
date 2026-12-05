import 'server-only'
import type { PoolClient } from 'pg'
import { CommerceError } from '../commerce/errors'
import { calculateQuote } from '../commerce/pricing'
import type { Selection, QuotedItem, Quote } from '../commerce/types'
import { rowToProduct } from '../supabaseClient'
import { catalog } from './catalog'

export type InventoryAmount = { kind: 'product' | 'option' | 'addon'; id: string; quantity: number }
export function inventoryAmounts(items: QuotedItem[]): Map<string, InventoryAmount> {
  const amounts = new Map<string, InventoryAmount>()
  for (const item of items) {
    const key = `${item.inventoryKind}:${item.inventoryId}`
    const current = amounts.get(key) ?? { kind: item.inventoryKind, id: item.inventoryId, quantity: 0 }
    current.quantity += item.quantity; amounts.set(key, current)
  }
  return amounts
}
export async function quote(client: PoolClient, selected: Selection[], lock = false, credit: Map<string, InventoryAmount> = new Map()): Promise<Quote> {
  const data = await catalog(client, Array.from(new Set(selected.map(i => i.productId))), lock)
  const items: QuotedItem[] = []
  const available = new Map<string, number>()
  for (const line of selected) {
    const product = data.products.find(p => p.id === line.productId)
    if (!product || !rowToProduct(product).isVisible) throw new CommerceError('PRODUCT_UNAVAILABLE', '판매 중인 상품이 아닙니다.', 409)
    const supplier = data.suppliers.find(s => s.id === product.supplier_id && s.is_active)
    if (!supplier) throw new CommerceError('SUPPLIER_UNASSIGNED', '상품 거래처 지정이 필요합니다.', 409)
    const options = data.options.filter(o => o.product_id === product.id && o.is_active)
    const option = line.optionId ? options.find(o => o.id === line.optionId) : undefined
    if ((line.optionId && !option) || (data.options.some(o => o.product_id === product.id) && !option)) throw new CommerceError('OPTION_REQUIRED', '유효한 필수 옵션을 선택해 주세요.', 409)
    const item: QuotedItem = { lineId: line.lineId, parentLineId: null, kind: 'product', productId: product.id, optionId: option?.id ?? null, addonId: null, productName: product.name, optionLabel: option ? `[${option.option_name}: ${option.option_value}]` : '', supplierId: supplier.id, supplierName: supplier.name, price: product.live_price + (option?.additional_price ?? 0), quantity: line.quantity, inventoryKind: option ? 'option' : 'product', inventoryId: option?.id ?? product.id }
    items.push(item); available.set(`${item.inventoryKind}:${item.inventoryId}`, option?.stock ?? product.quantity)
    for (const selectedAddon of line.addons ?? []) {
      const addon = data.addons.find(a => a.id === selectedAddon.addonId && a.product_id === product.id && a.is_active)
      if (!addon) throw new CommerceError('INVALID_ADDON', '이 상품에 속하는 추가상품을 선택해 주세요.', 409)
      items.push({ ...item, lineId: `${line.lineId}:addon:${addon.id}`, parentLineId: line.lineId, kind: 'addon', optionId: null, addonId: addon.id, productName: addon.addon_name, optionLabel: '', price: addon.price, quantity: selectedAddon.quantity, inventoryKind: 'addon', inventoryId: addon.id })
      available.set(`addon:${addon.id}`, addon.stock)
    }
  }
  for (const [key, amount] of Array.from(inventoryAmounts(items))) {
    if (amount.quantity > (available.get(key) ?? 0) + (credit.get(key)?.quantity ?? 0)) throw new CommerceError('INSUFFICIENT_STOCK', '선택 상품/옵션/추가상품의 재고가 부족합니다.', 409)
  }
  return calculateQuote(items, data.suppliers)
}

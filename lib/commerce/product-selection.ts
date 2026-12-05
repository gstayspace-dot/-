import type { Product } from '../types'
import type { CartItem } from '../cart-store'
import type { Selection, Quote } from './types'

export function selectionLabel(product: Product, line: Selection) {
  const option = product.options?.find(o => o.id === line.optionId)
  return option ? `[${option.option_name}: ${option.option_value}]` : '기본 상품'
}
export function selectionTotal(product: Product, lines: Selection[]) {
  return lines.reduce((sum, line) => sum + (product.livePrice + (product.options?.find(o => o.id === line.optionId)?.additional_price ?? 0)) * line.quantity + (line.addons ?? []).reduce((total, addon) => total + (product.addons?.find(a => a.id === addon.addonId)?.price ?? 0) * addon.quantity, 0), 0)
}
export function validateProductSelection(product: Product, lines: Selection[], cart: CartItem[] = []) {
  if (!lines.length) throw new Error('필수 옵션을 선택해 주세요.')
  if (!product.supplierId || !product.supplier?.is_active) throw new Error('현재 출고지 확인 중인 상품입니다.')
  const optionCounts = new Map<string | null, number>()
  const addonCounts = new Map<string, number>()
  const validQuantity = (quantity: number) => { if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 9999) throw new Error('수량은 1~9,999개로 입력해 주세요.') }
  for (const item of cart.filter(i => i.productId === product.id)) {
    optionCounts.set(item.optionId ?? null, (optionCounts.get(item.optionId ?? null) ?? 0) + item.quantity)
    for (const addon of item.addons ?? []) addonCounts.set(addon.addonId, (addonCounts.get(addon.addonId) ?? 0) + addon.quantity)
  }
  for (const line of lines) {
    validQuantity(line.quantity)
    const option = product.options?.find(o => o.id === line.optionId && o.is_active)
    if ((product.requiresOptions || (product.options?.length ?? 0) > 0) && !option) throw new Error('판매 중인 필수 옵션을 선택해 주세요.')
    if (line.optionId && !option) throw new Error('선택한 옵션을 확인해 주세요.')
    const key = line.optionId ?? null
    const count = (optionCounts.get(key) ?? 0) + line.quantity
    if (count > (option?.stock ?? product.quantity)) throw new Error('장바구니에 담긴 수량을 포함해 재고가 부족합니다.')
    optionCounts.set(key, count)
    for (const selected of line.addons ?? []) {
      validQuantity(selected.quantity)
      const addon = product.addons?.find(a => a.id === selected.addonId && a.is_active)
      const count = (addonCounts.get(selected.addonId) ?? 0) + selected.quantity
      if (!addon || count > addon.stock) throw new Error('추가 구성상품의 재고가 부족합니다.')
      addonCounts.set(selected.addonId, count)
    }
  }
}
export function selectedCartItems(product: Product, lines: Selection[], quote: Quote): CartItem[] {
  return lines.map(line => {
    const item = quote.items.find(i => i.lineId === line.lineId && i.kind === 'product')
    if (!item) throw new Error('선택 상품의 가격을 확인하지 못했습니다.')
    return {
      commerceVersion: 2, lineId: line.lineId, productId: product.id, productName: item.productName,
      optionId: item.optionId, optionLabel: item.optionLabel, supplierId: item.supplierId, supplierName: item.supplierName,
      price: item.price, quantity: item.quantity, imageUrl: product.imageUrl ?? '',
      maxQuantity: product.options?.find(o => o.id === line.optionId)?.stock ?? product.quantity,
      addons: quote.items.filter(a => a.parentLineId === line.lineId).map(a => ({ addonId: a.addonId!, addonName: a.productName, price: a.price, quantity: a.quantity })),
    }
  })
}
export function cartSelections(items: CartItem[]): Selection[] {
  return items.filter(i => i.commerceVersion === 2 && i.lineId).map(i => ({ lineId: i.lineId!, productId: i.productId, optionId: i.optionId, quantity: i.quantity, addons: (i.addons ?? []).map(a => ({ addonId: a.addonId, quantity: a.quantity })) }))
}

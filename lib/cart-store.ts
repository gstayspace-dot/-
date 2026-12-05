export type CartItem = {
  productId: string
  productName: string
  price: number
  quantity: number
  imageUrl: string
  commerceVersion?: 2
  lineId?: string
  supplierId?: string
  supplierName?: string
  optionId?: string | null
  optionLabel?: string
  stock?: number
  maxQuantity?: number
  addons?: { addonId: string; addonName: string; price: number; quantity: number }[]
}

import { marketingEvent } from './marketing/client'

const CART_KEY = 'tlc_cart_v1'

function load(): CartItem[] {
  if (typeof window === 'undefined') return []
  try { return JSON.parse(localStorage.getItem(CART_KEY) ?? '[]') as CartItem[] }
  catch { return [] }
}

function save(cart: CartItem[]): void {
  localStorage.setItem(CART_KEY, JSON.stringify(cart))
  window.dispatchEvent(new Event('cart-updated'))
}

export function cartItemKey(item: CartItem): string { return item.lineId ?? item.productId }
export function cartItemName(item: CartItem): string {
  return [item.productName, item.optionLabel, ...(item.addons ?? []).map(a => `[추가: ${a.addonName} ${a.quantity}개]`)].filter(Boolean).join(' ')
}
export function appendCartItems(items: CartItem[]): void { save([...load(), ...items]) }
export function replaceCart(items: CartItem[]): void { save(items) }
export function removePurchasedItems(purchased: CartItem[]): void {
  // Preserve anything added or edited in another tab while payment was in progress.
  const signature = (item: CartItem) => JSON.stringify([cartItemKey(item), item.productId, item.optionId ?? null, item.quantity, (item.addons ?? []).map(a => [a.addonId, a.quantity] as const).sort((a, b) => a[0].localeCompare(b[0]))])
  const paid = new Set(purchased.map(signature))
  save(load().filter(item => !paid.has(signature(item))))
}

export function getCart(): CartItem[] { return load() }

export function addToCart(item: Omit<CartItem, 'quantity'>): void {
  const cart = load()
  const idx = cart.findIndex(c => !c.commerceVersion && c.productId === item.productId)
  if (idx >= 0) { if (cart[idx].quantity >= Math.min(item.stock ?? 999, 999)) throw new Error('상품 재고를 확인해주세요.'); cart[idx].quantity++ } else { if (item.stock === 0) throw new Error('품절된 상품입니다.'); cart.push({ ...item, quantity: 1 }) }
  save(cart)
  marketingEvent('add_to_cart', item.productId)
}

export function setItemQuantity(productId: string, qty: number): void {
  const cart = load()
  if (!Number.isSafeInteger(qty)) return
  if (qty <= 0) { save(cart.filter(c => cartItemKey(c) !== productId)); return }
  const idx = cart.findIndex(c => cartItemKey(c) === productId)
  if (idx >= 0 && cart[idx].stock !== undefined && qty > Math.min(cart[idx].stock!, 999)) return
  if (idx >= 0 && cart[idx].maxQuantity !== undefined && qty > cart[idx].maxQuantity!) return
  if (idx >= 0 && cart[idx].maxQuantity !== undefined && cart.filter((c, index) => index !== idx && c.productId === cart[idx].productId && (c.optionId ?? null) === (cart[idx].optionId ?? null)).reduce((sum, c) => sum + c.quantity, qty) > cart[idx].maxQuantity!) return
  if (idx >= 0) { cart[idx].quantity = qty; save(cart) }
}

export function removeFromCart(productId: string): void {
  save(load().filter(c => cartItemKey(c) !== productId))
}

export function clearCart(): void { save([]) }

export function getCartTotal(cart: CartItem[]): number {
  return cart.reduce((s, i) => s + i.price * i.quantity + (i.addons ?? []).reduce((sum, a) => sum + a.price * a.quantity, 0), 0)
}

export function getCartCount(cart: CartItem[]): number {
  return cart.reduce((s, i) => s + i.quantity, 0)
}

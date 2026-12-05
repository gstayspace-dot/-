'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Product } from '@/lib/types'
import type { Quote } from '@/lib/commerce/types'
import { getCart, replaceCart, cartItemKey, type CartItem } from '@/lib/cart-store'
import { resolveCart, localQuote, applyQuote } from '@/lib/commerce/checkout'
import { cartSelections } from '@/lib/commerce/product-selection'

const emptyQuote: Quote = { items: [], shippingGroups: [], subtotal: 0, shippingTotal: 0, total: 0 }
export function useCommerceCart(suspended: boolean) {
  const [items, setItems] = useState<CartItem[]>([])
  const [quote, setQuote] = useState<Quote>(emptyQuote)
  const [issues, setIssues] = useState<ReturnType<typeof resolveCart>['issues']>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const products = useRef<Record<string, Product>>({})
  const epoch = useRef(0), ownWrite = useRef(false), abort = useRef<AbortController | null>(null)
  const write = useCallback((cart: CartItem[]) => { ownWrite.current = true; try { replaceCart(cart) } finally { ownWrite.current = false } }, [])
  const refresh = useCallback(async () => {
    if (suspended) return
    const revision = ++epoch.current
    abort.current?.abort(); const controller = new AbortController(); abort.current = controller
    setLoading(true); setError('')
    try {
      const stored = getCart()
      const cart = stored.map(item => item.lineId ? item : { ...item, lineId: crypto.randomUUID() })
      if (JSON.stringify(stored) !== JSON.stringify(cart)) write(cart)
      setItems(cart)
      if (!cart.length) { setQuote(emptyQuote); setIssues([]); return }
      const ids = Array.from(new Set(cart.map(i => i.productId)))
      const rows = await Promise.all(ids.map(async id => {
        try {
          const response = await fetch(`/api/products/${id}`, { cache: 'no-store', signal: controller.signal })
          return response.ok ? await response.json() as Product : null
        } catch { return null }
      }))
      if (revision !== epoch.current || controller.signal.aborted) return
      const catalog = Object.fromEntries(rows.filter((p): p is Product => !!p).map(p => [p.id, p]))
      products.current = catalog
      const resolved = resolveCart(cart, catalog)
      setIssues(resolved.issues)
      const next = cart.map(i => resolved.valid.find(v => v.lineId === i.lineId) ?? i)
      setItems(next)
      setQuote(localQuote(resolved.valid, catalog))
      if (!resolved.valid.length) return
      const response = await fetch('/api/cart/quote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: cartSelections(resolved.valid) }), signal: controller.signal })
      const result = await response.json() as Quote & { error?: string }
      if (revision !== epoch.current || controller.signal.aborted) return
      if (!response.ok) throw new Error(result.error ?? '배송비와 재고를 확인하지 못했습니다.')
      const priced = applyQuote(resolved.valid, catalog, result)
      const updated = cart.map(i => priced.find(p => p.lineId === i.lineId) ?? i)
      write(updated); setItems(updated); setQuote(result)
    } catch (err) { if (revision === epoch.current && !controller.signal.aborted) setError(err instanceof Error ? err.message : '장바구니를 확인하지 못했습니다.') }
    finally { if (revision === epoch.current && !controller.signal.aborted) setLoading(false) }
  }, [suspended, write])
  const invalidate = useCallback(() => { epoch.current++; abort.current?.abort() }, [])
  useEffect(() => {
    if (suspended) { invalidate(); return }
    void refresh()
    const changed = () => { if (!ownWrite.current) void refresh() }
    window.addEventListener('storage', changed); window.addEventListener('cart-updated', changed)
    return () => { invalidate(); window.removeEventListener('storage', changed); window.removeEventListener('cart-updated', changed) }
  }, [refresh, suspended, invalidate])
  function commit(next: CartItem[]) {
    write(next); setItems(next); setError(''); setLoading(true)
    try { const resolved = resolveCart(next, products.current); setIssues(resolved.issues); setQuote(localQuote(resolved.valid, products.current)) } catch { /* Server validation below is authoritative. */ }
    void refresh()
  }
  function quantity(key: string, count: number) {
    if (!Number.isInteger(count) || count < 1 || count > 9999) return
    const current = getCart(); const item = current.find(i => cartItemKey(i) === key)
    if (!item) return
    const total = current.filter(i => i.productId === item.productId && (i.optionId ?? null) === (item.optionId ?? null)).reduce((sum, i) => sum + (cartItemKey(i) === key ? count : i.quantity), 0)
    if (count > item.quantity && item.maxQuantity !== undefined && total > item.maxQuantity) { setError('선택 옵션의 재고가 부족합니다.'); return }
    commit(current.map(i => cartItemKey(i) === key ? { ...i, quantity: count } : i))
  }
  function addonQuantity(key: string, addonId: string, count: number) {
    if (!Number.isInteger(count) || count < 0 || count > 9999) return
    const current = getCart(), item = current.find(i => cartItemKey(i) === key)
    if (!item) return
    const addon = products.current[item.productId]?.addons?.find(a => a.id === addonId)
    const total = current.filter(i => i.productId === item.productId).reduce((sum, i) => sum + (i.addons ?? []).filter(a => a.addonId === addonId).reduce((n, a) => n + (cartItemKey(i) === key ? count : a.quantity), 0), 0)
    const oldQuantity = item.addons?.find(a => a.addonId === addonId)?.quantity ?? 0
    if (!addon || (count > oldQuantity && total > addon.stock)) { setError('추가 구성상품의 재고가 부족합니다.'); return }
    commit(current.map(i => cartItemKey(i) === key ? { ...i, addons: (i.addons ?? []).flatMap(a => a.addonId === addonId ? count ? [{ ...a, quantity: count }] : [] : [a]) } : i))
  }
  return { items, quote, issues, error, loading, refresh, quantity, addonQuantity, remove: (key: string) => commit(getCart().filter(i => cartItemKey(i) !== key)) }
}

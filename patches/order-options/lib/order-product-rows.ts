import type { ProductMetaRegistry } from './supabaseClient'

export type OrderProductRow = { id: string; label?: string; representative?: boolean }

/**
 * Admin order search rows. When a representative product matches the search, every choice saved
 * under it is listed right there in the saved order, so no 구성 is missed. An option that matches
 * on its own (e.g. "포케볼 2인") is listed alone. The representative stays orderable, marked 대표.
 */
export function orderProductRows(matchedIds: string[], registry: ProductMetaRegistry): OrderProductRow[] {
  const rows = new Map<string, OrderProductRow>()
  const choicesOf = (id: string) => [...(registry[id]?.purchaseConfig?.variants ?? []), ...(registry[id]?.purchaseConfig?.addons ?? [])]
  const add = (row: OrderProductRow) => { if (!rows.has(row.id)) rows.set(row.id, row) }
  const addGroup = (id: string) => {
    const choices = choicesOf(id)
    const ownChoice = choices.some(choice => choice.productId === id)
    const hasVariants = (registry[id]?.purchaseConfig?.variants ?? []).length > 0
    if (!ownChoice && !hasVariants) add({ id, representative: true })
    for (const choice of choices) add({ id: choice.productId, label: choice.label?.trim() || undefined })
    if (!ownChoice && hasVariants) add({ id, representative: true })
  }
  for (const id of matchedIds) {
    if (rows.has(id)) continue
    const owner = choicesOf(id).length ? id : matchedIds.find(other => choicesOf(other).some(choice => choice.productId === id))
    if (owner) addGroup(owner)
    add({ id })
  }
  return Array.from(rows.values())
}

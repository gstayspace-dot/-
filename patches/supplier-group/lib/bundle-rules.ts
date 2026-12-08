import type { ProductMetaRegistry } from './supabaseClient'

const choiceIds = (entry: ProductMetaRegistry[string] | undefined) =>
  [...(entry?.purchaseConfig?.variants ?? []), ...(entry?.purchaseConfig?.addons ?? [])].map(choice => choice.productId)

/**
 * Products whose supplier (출고지) follows the representative product's supplier.
 * Skipped: a product linked under another representative too (it may ship from
 * elsewhere), and a product that is itself a representative with its own options.
 */
export function bundleSupplierFollowers(registry: ProductMetaRegistry, representativeId: string): string[] {
  const own = Array.from(new Set(choiceIds(registry[representativeId]))).filter(id => id !== representativeId)
  return own.filter(id =>
    !choiceIds(registry[id]).length &&
    !Object.entries(registry).some(([otherId, entry]) => otherId !== representativeId && choiceIds(entry).includes(id)))
}

/**
 * Option products are sold only through their representative product, so an option is
 * sold out when every representative it belongs to is marked sold out.
 */
export function soldOutThroughRepresentative(registry: ProductMetaRegistry, productId: string): boolean {
  const parents = Object.entries(registry).filter(([id, entry]) => id !== productId && choiceIds(entry).includes(productId))
  return parents.length > 0 && parents.every(([, entry]) => entry.isSoldOut === true)
}

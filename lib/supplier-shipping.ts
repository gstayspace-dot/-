export const DEFAULT_FREE_SHIPPING_THRESHOLD = 50_000
export const DEFAULT_SUPPLIER_SHIPPING_FEE = 4_000

export type Supplier = {
  id: string
  name: string
  free_shipping_threshold: number
  shipping_fee: number
  created_at: string
}

/** price is the unit price in KRW, never a client-provided line subtotal. */
export type SupplierCartItem = {
  supplier_id: string | null | undefined
  price: number
  quantity: number
}

export type SupplierShippingPolicy = Pick<Supplier, 'id' | 'free_shipping_threshold' | 'shipping_fee'>

function assertMoney(value: number, field: string) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${field} must be a non-negative safe integer in KRW`)
  }
}

/** Never combine unassigned products into an invented supplier group. */
export function groupCartItemsBySupplier<T extends SupplierCartItem>(items: readonly T[]): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    if (typeof item.supplier_id !== 'string' || !item.supplier_id.trim()) {
      throw new Error('A supplier_id is required for every cart item')
    }
    assertMoney(item.price, 'price')
    if (!Number.isSafeInteger(item.quantity) || item.quantity <= 0) {
      throw new Error('quantity must be a positive safe integer')
    }
    const group = groups.get(item.supplier_id)
    if (group) group.push(item)
    else groups.set(item.supplier_id, [item])
  }
  return groups
}

/**
 * Supply DB policies to use supplier settings; omitted policies use the defaults.
 * A provided policy list must cover every supplier in the cart.
 * Callers creating orders must load prices, supplier IDs and policies from the DB.
 */
export function calculateSupplierShipping<T extends SupplierCartItem>(
  items: readonly T[],
  policies?: readonly SupplierShippingPolicy[],
) {
  const policyById = new Map<string, SupplierShippingPolicy>()
  for (const policy of policies ?? []) {
    if (policyById.has(policy.id)) throw new Error(`Duplicate supplier policy: ${policy.id}`)
    assertMoney(policy.free_shipping_threshold, 'free_shipping_threshold')
    assertMoney(policy.shipping_fee, 'shipping_fee')
    policyById.set(policy.id, policy)
  }

  const groups = Array.from(groupCartItemsBySupplier(items), ([supplier_id, groupItems]) => {
    const policy = policyById.get(supplier_id)
    if (policies !== undefined && !policy) throw new Error(`Missing supplier policy: ${supplier_id}`)
    const subtotal = groupItems.reduce((sum, item) => {
      const next = sum + item.price * item.quantity
      assertMoney(next, 'subtotal')
      return next
    }, 0)
    const threshold = policy?.free_shipping_threshold ?? DEFAULT_FREE_SHIPPING_THRESHOLD
    const shippingFee = subtotal >= threshold ? 0 : policy?.shipping_fee ?? DEFAULT_SUPPLIER_SHIPPING_FEE
    return { supplier_id, items: groupItems, subtotal, shippingFee }
  })
  const totalShippingFee = groups.reduce((sum, group) => {
    const next = sum + group.shippingFee
    assertMoney(next, 'totalShippingFee')
    return next
  }, 0)
  return { groups, totalShippingFee }
}

export function calculateTotalShippingFee(
  items: readonly SupplierCartItem[],
  policies?: readonly SupplierShippingPolicy[],
): number {
  return calculateSupplierShipping(items, policies).totalShippingFee
}

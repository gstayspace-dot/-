// Moving a bundled product in the admin list moves the representative product
// and every linked option/add-on product together, kept directly after it.
import type { PurchaseConfig } from './purchase-config'

export type BlockOrderRow = { id: string; sort_order: number | null; is_live: boolean | null }
export type BlockOrderGroup = 'live' | 'general' | null
export type BlockSortUpdate = { id: string; sortOrder: number }
type Bundle = { id: string } & Pick<PurchaseConfig, 'variants' | 'addons'>

const inGroup = (row: BlockOrderRow, group: BlockOrderGroup) =>
  group === 'live' ? row.is_live === true : group === 'general' ? row.is_live !== true : true

/** Representative first, then its linked products in option order. A single id when the product is not bundled. */
export function bundleBlock(productId: string, bundles: Bundle[]): string[] {
  const representatives = new Set(bundles.map(bundle => bundle.id))
  const bundle = bundles.find(b => b.id === productId)
    ?? (representatives.has(productId) ? undefined : bundles.find(b => [...b.variants, ...b.addons].some(choice => choice.productId === productId)))
  if (!bundle) return [productId]
  const members = [...bundle.variants, ...bundle.addons].map(choice => choice.productId)
    .filter(id => id !== bundle.id && !representatives.has(id))
  return Array.from(new Set([bundle.id, ...members]))
}

function stableOrders(rows: BlockOrderRow[]) {
  const seen = new Set<number>()
  return rows.every(row => {
    if (typeof row.sort_order !== 'number' || !Number.isSafeInteger(row.sort_order) || seen.has(row.sort_order)) return false
    seen.add(row.sort_order)
    return true
  })
}

/**
 * rows: every product in current global display order.
 * mode 'drop' (drag and drop): targetIndex is where the dragged product would land alone;
 *   the block goes right after the product that would then precede it.
 * mode 'final' (typed position): the representative ends up at targetIndex in the visible list.
 */
export function blockMoveUpdates(rows: BlockOrderRow[], blockIds: string[], productId: string, targetIndex: number, group: BlockOrderGroup, step: number, mode: 'drop' | 'final' = 'drop'): BlockSortUpdate[] | null {
  const scoped = rows.filter(row => inGroup(row, group))
  const fromIndex = scoped.findIndex(row => row.id === productId)
  if (fromIndex < 0) return null
  const scopedIds = new Set(scoped.map(row => row.id))
  const block = blockIds.filter(id => scopedIds.has(id))
  if (!block.includes(productId)) block.unshift(productId)
  const inBlock = new Set(block)

  let anchor: BlockOrderRow | undefined, following: BlockOrderRow | undefined
  if (mode === 'final') {
    const others = scoped.filter(row => !inBlock.has(row.id))
    const position = Math.max(0, Math.min(Math.trunc(targetIndex), others.length))
    anchor = others[position - 1]
    if (!anchor) following = others[0]
  } else {
    // Where would the dragged product land alone? Its nearest non-bundle neighbour above is the anchor.
    const single = scoped.filter(row => row.id !== productId)
    const clamped = Math.max(0, Math.min(Math.trunc(targetIndex), single.length))
    single.splice(clamped, 0, scoped[fromIndex])
    for (let i = clamped - 1; i >= 0; i--) if (!inBlock.has(single[i].id)) { anchor = single[i]; break }
    if (!anchor) following = single.find(row => !inBlock.has(row.id))
  }

  const byId = new Map(rows.map(row => [row.id, row]))
  const moving = block.map(id => byId.get(id)!).filter(Boolean)
  const rest = rows.filter(row => !inBlock.has(row.id))
  let insertAt = 0
  if (anchor) insertAt = rest.findIndex(row => row.id === anchor!.id) + 1
  else if (following) insertAt = rest.findIndex(row => row.id === following!.id)
  if (insertAt < 0) insertAt = 0
  const after = [...rest.slice(0, insertAt), ...moving, ...rest.slice(insertAt)]
  if (after.every((row, index) => row.id === rows[index].id)) return []

  const spaced = () => after.map((row, index) => ({ id: row.id, sortOrder: (index + 1) * step }))
  if (!stableOrders(rows)) return spaced()
  const previous = after[insertAt - 1], next = after[insertAt + moving.length]
  const k = moving.length
  if (!previous && !next) return moving.map((row, i) => ({ id: row.id, sortOrder: (i + 1) * step }))
  if (!previous) return moving.map((row, i) => ({ id: row.id, sortOrder: next.sort_order! - (k - i) * step }))
  if (!next) return moving.map((row, i) => ({ id: row.id, sortOrder: previous.sort_order! + (i + 1) * step }))
  const gap = Math.floor((next.sort_order! - previous.sort_order!) / (k + 1))
  if (gap < 1) return spaced()
  return moving.map((row, i) => ({ id: row.id, sortOrder: previous.sort_order! + (i + 1) * gap }))
}

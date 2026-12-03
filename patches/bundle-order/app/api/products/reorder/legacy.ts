import { NextResponse } from 'next/server'
import {
  BRAND_REGISTRY_PRODUCT_ID,
  CATEGORY_REGISTRY_PRODUCT_ID,
  PRODUCT_META_REGISTRY_PRODUCT_ID,
  PRODUCT_SORT_ORDER_STEP,
  supabase,
} from '@/lib/supabaseClient'
import { purchaseGroups } from '@/lib/purchase-config-server'
import { blockMoveUpdates, bundleBlock } from '@/lib/product-block-order'

type ProductOrderRow = {
  id: string
  sort_order: number | null
  created_at: string | null
  is_live: boolean | null
}

type SortUpdate = {
  id: string
  sortOrder: number
}

type ProductOrderGroup = 'live' | 'general' | null

function isSortUpdate(value: unknown): value is SortUpdate {
  if (!value || typeof value !== 'object') return false
  const candidate = value as { id?: unknown; sortOrder?: unknown }
  return typeof candidate.id === 'string' && Number.isSafeInteger(candidate.sortOrder)
}

function parseProductOrderGroup(value: unknown): ProductOrderGroup {
  if (value === 'live') return 'live'
  if (value === 'general') return 'general'
  return null
}

function rowMatchesGroup(row: ProductOrderRow, group: ProductOrderGroup) {
  if (group === 'live') return row.is_live === true
  if (group === 'general') return row.is_live !== true
  return true
}

function rowOrder(row: ProductOrderRow, index: number) {
  return typeof row.sort_order === 'number' && Number.isSafeInteger(row.sort_order)
    ? row.sort_order
    : (index + 1) * PRODUCT_SORT_ORDER_STEP
}

function hasUnstableOrder(rows: ProductOrderRow[]) {
  const seen = new Set<number>()
  return rows.some((row, index) => {
    if (typeof row.sort_order !== 'number' || !Number.isSafeInteger(row.sort_order)) return true
    const order = rowOrder(row, index)
    if (seen.has(order)) return true
    seen.add(order)
    return false
  })
}

function evenlySpacedUpdates(rows: ProductOrderRow[]): SortUpdate[] {
  return rows.map((row, index) => ({
    id: row.id,
    sortOrder: (index + 1) * PRODUCT_SORT_ORDER_STEP,
  }))
}

function orderBetween(
  previous: ProductOrderRow | undefined,
  next: ProductOrderRow | undefined,
  previousIndex: number,
  nextIndex: number,
) {
  if (!previous && !next) return PRODUCT_SORT_ORDER_STEP
  if (!previous && next) return rowOrder(next, nextIndex) - PRODUCT_SORT_ORDER_STEP
  if (previous && !next) return rowOrder(previous, previousIndex) + PRODUCT_SORT_ORDER_STEP

  const previousOrder = rowOrder(previous!, previousIndex)
  const nextOrder = rowOrder(next!, nextIndex)
  if (nextOrder - previousOrder <= 1) return null
  return Math.floor((previousOrder + nextOrder) / 2)
}

async function readOrderedRows() {
  return supabase
    .from('products')
    .select('id,sort_order,created_at,is_live')
    .neq('id', BRAND_REGISTRY_PRODUCT_ID)
    .neq('id', CATEGORY_REGISTRY_PRODUCT_ID)
    .neq('id', PRODUCT_META_REGISTRY_PRODUCT_ID)
    .order('sort_order', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false })
}

async function applySortUpdates(updates: SortUpdate[]) {
  const batchSize = 10

  for (let index = 0; index < updates.length; index += batchSize) {
    const batch = updates.slice(index, index + batchSize)
    const results = await Promise.all(
      batch.map(({ id, sortOrder }) =>
        supabase.from('products').update({ sort_order: sortOrder }).eq('id', id),
      ),
    )
    const error = results.find(result => result.error)?.error
    if (error) return error
  }

  return null
}

function getMoveUpdates(
  rows: ProductOrderRow[],
  productId: string,
  targetIndex: number,
  group: ProductOrderGroup,
) {
  const scopedRows = rows.filter(row => rowMatchesGroup(row, group))
  const fromIndex = scopedRows.findIndex(row => row.id === productId)
  if (fromIndex < 0) return { error: 'Product not found' as const }

  const clampedTargetIndex = Math.max(0, Math.min(Number(targetIndex), scopedRows.length - 1))
  if (fromIndex === clampedTargetIndex) return { updates: [] as SortUpdate[] }

  const scopedAfter = [...scopedRows]
  const [moved] = scopedAfter.splice(fromIndex, 1)
  scopedAfter.splice(clampedTargetIndex, 0, moved)

  const previousScoped = scopedAfter[clampedTargetIndex - 1]
  const nextScoped = scopedAfter[clampedTargetIndex + 1]
  const globalWithoutMoved = rows.filter(row => row.id !== productId)

  let insertIndex = 0
  if (previousScoped) {
    const previousIndex = globalWithoutMoved.findIndex(row => row.id === previousScoped.id)
    if (previousIndex < 0) return { updates: evenlySpacedUpdates(rows) }
    insertIndex = previousIndex + 1
  } else if (nextScoped) {
    insertIndex = globalWithoutMoved.findIndex(row => row.id === nextScoped.id)
  }
  if (insertIndex < 0) return { updates: evenlySpacedUpdates(rows) }

  const globalAfter = [...globalWithoutMoved]
  globalAfter.splice(insertIndex, 0, moved)

  const nextOrder = orderBetween(
    globalAfter[insertIndex - 1],
    globalAfter[insertIndex + 1],
    insertIndex - 1,
    insertIndex + 1,
  )
  const updates = nextOrder === null || hasUnstableOrder(rows)
    ? evenlySpacedUpdates(globalAfter)
    : [{ id: productId, sortOrder: nextOrder }]

  return { updates }
}

// body:
// - { updates: [{ id, sortOrder }] } updates only the provided products.
// - { productId, targetIndex, group? } moves one product inside all/live/general order.
// - { orderedIds } keeps compatibility with older clients and stores a spaced full order.
// - { normalize: true } rewrites current visual order into 1000-step sort_order values.
export async function POST(request: Request) {
  const body = (await request.json()) as {
    updates?: unknown
    orderedIds?: unknown
    productId?: unknown
    targetIndex?: unknown
    group?: unknown
    normalize?: unknown
    position?: unknown
  }

  if (body.normalize === true) {
    const { data: rows, error: readError } = await readOrderedRows()
    if (readError) return NextResponse.json({ error: readError.message }, { status: 500 })

    const updates = evenlySpacedUpdates((rows ?? []) as ProductOrderRow[])
    const error = await applySortUpdates(updates)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true, updates })
  }

  if (Array.isArray(body.updates)) {
    const updates = body.updates.filter(isSortUpdate)
    if (updates.length !== body.updates.length || updates.length === 0) {
      return NextResponse.json({ error: 'updates must contain valid id and sortOrder values' }, { status: 400 })
    }

    const error = await applySortUpdates(updates)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true, updates })
  }

  if (typeof body.productId === 'string' && Number.isInteger(body.targetIndex)) {
    const { data: rows, error: readError } = await readOrderedRows()
    if (readError) return NextResponse.json({ error: readError.message }, { status: 500 })

    const orderedRows = (rows ?? []) as ProductOrderRow[]
    const group = parseProductOrderGroup(body.group)
    // A bundled product moves together with its representative and linked option products.
    const block = await purchaseGroups().then(({ groups }) => bundleBlock(body.productId as string, groups)).catch(() => [body.productId as string])
    let updates: SortUpdate[]
    if (block.length > 1) {
      const blockUpdates = blockMoveUpdates(orderedRows, block, body.productId, Number(body.targetIndex), group, PRODUCT_SORT_ORDER_STEP, body.position === 'final' ? 'final' : 'drop')
      if (!blockUpdates) return NextResponse.json({ error: 'Product not found' }, { status: 404 })
      updates = blockUpdates
    } else {
      const result = getMoveUpdates(orderedRows, body.productId, Number(body.targetIndex), group)
      if ('error' in result) return NextResponse.json({ error: result.error }, { status: 404 })
      updates = result.updates
    }

    const error = await applySortUpdates(updates)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true, updates, moved: block })
  }

  const { orderedIds } = body
  if (!Array.isArray(orderedIds) || orderedIds.some(id => typeof id !== 'string')) {
    return NextResponse.json({ error: 'orderedIds must be an array of strings' }, { status: 400 })
  }

  const updates = (orderedIds as string[]).map((id, index) => ({
    id,
    sortOrder: (index + 1) * PRODUCT_SORT_ORDER_STEP,
  }))
  const error = await applySortUpdates(updates)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ success: true, updates })
}

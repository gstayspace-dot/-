import { NextResponse, type NextRequest } from 'next/server'
import { receiptAdmin } from '@/lib/receipt-admin-auth'
import { PRODUCT_PUBLIC_SELECT, productBodyToRow, readProductMetaRegistry, rowToProduct, savePurchaseConfig, supabase, updateProductMetaRegistryEntry, type DbProduct } from '@/lib/supabaseClient'
import type { PurchaseChoice, PurchaseConfig } from '@/lib/purchase-config'
import { parseQuickOptionPayload, quickOptionName } from '@/lib/quick-options'
export const dynamic = 'force-dynamic'

const validId = (id: unknown): id is string => typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) && !id.startsWith('00000000-')
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } })

// Hide (never delete) an auto-created option that was removed, so past orders keep their product.
async function hideProduct(id: string) {
  const { data, error } = await supabase.from('products').select(PRODUCT_PUBLIC_SELECT).eq('id', id).maybeSingle()
  if (error) return error.message
  if (!data) return null
  const product = rowToProduct(data as DbProduct)
  const row = productBodyToRow({ ...product, isVisible: false })
  const update = await supabase.from('products').update({ specs: row.specs }).eq('id', id)
  if (update.error) return update.error.message
  const meta = await updateProductMetaRegistryEntry(id, { brand: product.brand, category: product.category, isVisible: false, isBest: false })
  return meta ? meta.message : null
}

/**
 * Replaces the representative product's option list in one request.
 * Rows without productId become new products (same supplier, image, brand, category);
 * rows with productId must already belong to this product and get their name/price/stock updated.
 */
export async function PUT(request: NextRequest, { params }: { params: { id: string } }) {
  if (!await receiptAdmin(request)) return fail('관리자 로그인이 필요합니다.', 401)
  if (!validId(params.id)) return fail('상품 ID를 확인해주세요.')
  let body: unknown
  try { body = await request.json() } catch { return fail('요청 형식이 올바르지 않습니다.') }
  const payload = parseQuickOptionPayload(body)
  if ('error' in payload) return fail(payload.error)

  const { data: representativeRow, error: representativeError } = await supabase.from('products').select(PRODUCT_PUBLIC_SELECT).eq('id', params.id).maybeSingle()
  if (representativeError) return fail('대표 상품을 불러오지 못했습니다. 잠시 후 다시 시도해주세요.', 503)
  if (!representativeRow) return fail('대표 상품을 찾지 못했습니다.', 404)
  const representative = rowToProduct(representativeRow as DbProduct)

  let registry
  try { registry = await readProductMetaRegistry() } catch (error) { return fail(error instanceof Error ? error.message : '상품 구성을 불러오지 못했습니다.', 503) }
  const current: PurchaseConfig = registry[params.id]?.purchaseConfig ?? { variants: [], addons: [] }
  const version = JSON.stringify(current)
  if (payload.version !== version) return fail('다른 화면에서 옵션 구성이 바뀌었습니다. [다시 불러오기] 후 저장해주세요.', 409)

  const existing = new Map<string, PurchaseChoice>([...current.variants, ...current.addons].map(choice => [choice.productId, choice]))
  const kept = payload.rows.filter(row => row.productId)
  if (kept.some(row => !existing.has(row.productId!))) return fail('이 대표 상품에 연결되지 않은 옵션이 포함되어 있습니다. 다시 불러온 뒤 저장해주세요.', 409)
  if (payload.rows.some(row => row.kind === 'addons' && row.productId === params.id)) return fail('대표 상품 자신은 추가 구성으로 넣을 수 없습니다.')
  const before = new Map<string, { live_price: number; original_price: number; quantity: number; name: string }>()
  if (kept.length) {
    const found = await supabase.from('products').select('id,name,live_price,original_price,quantity').in('id', kept.map(row => row.productId!))
    if (found.error) return fail('옵션 상품을 불러오지 못했습니다. 잠시 후 다시 시도해주세요.', 503)
    for (const row of found.data ?? []) before.set(row.id, row)
    if (before.size !== kept.length) return fail('삭제된 옵션 상품이 있습니다. 다시 불러온 뒤 저장해주세요.', 409)
  }

  const created: string[] = []
  const next: PurchaseConfig = { ...current, variants: [], addons: [] }
  if (payload.optionLabel !== undefined) {
    if (payload.optionLabel) next.optionLabel = payload.optionLabel
    else delete next.optionLabel
  }
  try {
    let offset = 0
    for (const row of payload.rows) {
      if (row.productId) {
        next[row.kind].push({ ...existing.get(row.productId)!, label: row.label })
        continue
      }
      const id = crypto.randomUUID()
      const insert = productBodyToRow({
        name: quickOptionName(representative.name, row.label),
        imageUrl: representative.imageUrl,
        supplierId: representative.supplierId ?? null,
        brand: representative.brand,
        category: representative.category,
        isVisible: true,
        isBest: false,
        originalPrice: Math.max(representative.originalPrice, row.livePrice),
        livePrice: row.livePrice,
        quantity: row.quantity,
        specs: '',
        description: '',
      })
      offset += 1
      // Sort right after the representative product in the admin list.
      const { error } = await supabase.from('products').insert([{ ...insert, id, is_live: false, sort_order: (representative.sortOrder ?? 0) + offset }] as unknown[])
      if (error) throw new Error(`옵션 "${row.label}"을(를) 만들지 못했습니다. 잠시 후 다시 시도해주세요.`)
      created.push(id)
      next[row.kind].push({ productId: id, label: row.label, created: true })
    }
    const saveError = await savePurchaseConfig(params.id, next, version)
    if (saveError) throw Object.assign(new Error(saveError.message), { status: 409 })
  } catch (error) {
    // Nothing references the new products yet (no config, no orders), so remove them.
    if (created.length) await supabase.from('products').delete().in('id', created)
    return fail(error instanceof Error ? error.message : '옵션 저장에 실패했습니다.', (error as { status?: number }).status ?? 500)
  }

  const warnings: string[] = []
  for (const row of kept) {
    const id = row.productId!, old = before.get(id)!, choice = existing.get(id)!
    const update: Record<string, unknown> = {}
    if (old.live_price !== row.livePrice) update.live_price = row.livePrice
    if (old.original_price < row.livePrice) update.original_price = row.livePrice
    if (old.quantity !== row.quantity) update.quantity = row.quantity
    // Only rename products created here; separately registered products keep their own names.
    if (choice.created) {
      const name = quickOptionName(representative.name, row.label)
      if (old.name !== name) update.name = name
    }
    if (!Object.keys(update).length) continue
    const { error } = await supabase.from('products').update(update).eq('id', id)
    if (error) warnings.push(`${row.label}: 가격·재고 반영 실패`)
  }
  const removed = Array.from(existing.values()).filter(choice => !payload.rows.some(row => row.productId === choice.productId))
  for (const choice of removed) {
    if (!choice.created) continue
    const linkedElsewhere = Object.entries(registry).some(([id, entry]) => id !== params.id && [...(entry.purchaseConfig?.variants ?? []), ...(entry.purchaseConfig?.addons ?? [])].some(c => c.productId === choice.productId))
    if (linkedElsewhere) continue
    const error = await hideProduct(choice.productId)
    if (error) warnings.push(`${choice.label}: 숨김 처리 실패`)
  }
  return NextResponse.json({ ok: true, created: created.length, hidden: removed.filter(choice => choice.created).length, warnings }, { headers: { 'Cache-Control': 'no-store' } })
}

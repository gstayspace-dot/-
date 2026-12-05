import 'server-only'
import { CommerceError } from '../commerce/errors'
import { integer, object, text, uuid } from '../commerce/validation'
import { BRAND_REGISTRY_PRODUCT_ID, CATEGORY_REGISTRY_PRODUCT_ID, PRODUCT_META_REGISTRY_PRODUCT_ID, rowToProduct, toPublicProduct, type DbProduct } from '../supabaseClient'
import { transaction } from './db'
import { commerceLock } from './catalog'

const registryIds = [BRAND_REGISTRY_PRODUCT_ID, CATEGORY_REGISTRY_PRODUCT_ID, PRODUCT_META_REGISTRY_PRODUCT_ID]
export async function reorderProducts(input: Record<string, unknown>) {
  return transaction(async client => {
    await commerceLock(client)
    const rows = (await client.query<{ id: string }>('SELECT id FROM public.products WHERE NOT(id=ANY($1::uuid[])) ORDER BY sort_order ASC NULLS LAST,created_at DESC FOR UPDATE', [registryIds])).rows
    let updates: { id: string; order: number }[]
    if (input.productId !== undefined) {
      const id = uuid(input.productId)
      const target = integer(input.targetIndex, '노출 위치')
      const ordered = rows.map(r => r.id); const from = ordered.indexOf(id)
      if (from < 0) throw new CommerceError('NOT_FOUND', '상품을 찾을 수 없습니다.', 404)
      ordered.splice(from, 1); ordered.splice(Math.min(target, ordered.length), 0, id)
      updates = ordered.map((value, index) => ({ id: value, order: index }))
    } else if (Array.isArray(input.updates)) {
      updates = input.updates.map(raw => { const row = object(raw); return { id: uuid(row.id), order: integer(row.sortOrder, '노출 순서') } })
    } else if (Array.isArray(input.orderedIds)) updates = input.orderedIds.map((id, index) => ({ id: uuid(id), order: index }))
    else throw new CommerceError('INVALID_ORDERING', '노출 순서를 확인해 주세요.')
    if (!updates.length || updates.length > 5000 || new Set(updates.map(u => u.id)).size !== updates.length || updates.some(u => !rows.some(r => r.id === u.id))) throw new CommerceError('INVALID_ORDERING', '중복되거나 존재하지 않는 상품입니다.')
    await client.query('UPDATE public.products p SET sort_order=u.position FROM unnest($1::uuid[],$2::integer[]) AS u(id,position) WHERE p.id=u.id', [updates.map(u => u.id), updates.map(u => u.order)])
    return { success: true }
  })
}
export async function setLiveProduct(input: Record<string, unknown>, active: boolean) {
  return transaction(async client => {
    await commerceLock(client)
    const id = input.productId === undefined && !active ? null : uuid(input.productId)
    if (id && registryIds.includes(id)) throw new CommerceError('INVALID_PRODUCT', '시스템 상품입니다.')
    const result = await client.query('UPDATE public.products SET is_live=$2 WHERE ($1::uuid IS NULL OR id=$1) AND NOT(id=ANY($3::uuid[])) RETURNING id', [id, active, registryIds])
    if (id && !result.rowCount) throw new CommerceError('NOT_FOUND', '상품을 찾을 수 없습니다.', 404)
    return { success: true, ...(id ? { productId: id } : {}) }
  })
}
export async function liveProducts() {
  return transaction(async client => ({ products: (await client.query<DbProduct>('SELECT * FROM public.products WHERE is_live=true AND NOT(id=ANY($1::uuid[])) ORDER BY sort_order ASC NULLS LAST,created_at DESC', [registryIds])).rows.map(rowToProduct).filter(p => p.isVisible).map(toPublicProduct) }), true)
}
function normalize(values: string[]) { return Array.from(new Set(values.filter(Boolean))).sort((a, b) => a.localeCompare(b, 'ko-KR')) }
export async function registryValues(kind: 'brand' | 'category', action: 'read' | 'add' | 'remove', value?: unknown) {
  const id = kind === 'brand' ? BRAND_REGISTRY_PRODUCT_ID : CATEGORY_REGISTRY_PRODUCT_ID
  const prefix = kind === 'brand' ? '[[BRAND_REGISTRY]]\n' : '[[CATEGORY_REGISTRY]]\n'
  const resultKey = kind === 'brand' ? 'brands' : 'categories'
  return transaction(async client => {
    if (action !== 'read') await commerceLock(client)
    const rows = (await client.query<DbProduct>('SELECT * FROM public.products')).rows
    const used = normalize(rows.filter(r => !registryIds.includes(r.id)).map(r => rowToProduct(r)[kind]))
    const specs = rows.find(r => r.id === id)?.specs
    let registry: string[] = []
    if (specs?.startsWith(prefix)) {
      try { const parsed: unknown = JSON.parse(specs.slice(prefix.length)); if (Array.isArray(parsed)) registry = parsed.filter((item): item is string => typeof item === 'string').map(s => s.trim()).filter(Boolean) } catch { /* Legacy malformed registry does not override product values. */ }
    }
    if (action === 'read') return { [resultKey]: normalize([...registry, ...used]) }
    const name = text(value, kind === 'brand' ? '브랜드명' : '카테고리명')
    if (action === 'remove' && used.includes(name)) throw new CommerceError('REGISTRY_IN_USE', '상품에서 사용 중인 항목은 삭제할 수 없습니다.', 409)
    const next = normalize(action === 'add' ? [...registry, ...used, name] : registry.filter(v => v !== name))
    await client.query('INSERT INTO public.products(id,name,image_url,original_price,live_price,quantity,specs,is_live,sort_order) VALUES($1,$2,\'\',0,0,0,$3,false,$4) ON CONFLICT(id) DO UPDATE SET specs=EXCLUDED.specs', [id, kind === 'brand' ? '__BRAND_REGISTRY__' : '__CATEGORY_REGISTRY__', prefix + JSON.stringify(next), kind === 'brand' ? 999999 : 999998])
    return { [resultKey]: next }
  }, action === 'read')
}

import 'server-only'
import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { CommerceError } from '../commerce/errors'
import { integer, object, text, uuid } from '../commerce/validation'
import type { ProductOption, ProductAddon, Supplier } from '../commerce/types'
import { productBodyToRow, rowToProduct, toPublicProduct, type DbProduct } from '../supabaseClient'
import { transaction } from './db'

export type CatalogProduct = DbProduct & { supplier_id: string | null }
const reserved = ['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000003']
export async function catalog(client: PoolClient, ids: string[], lock = false) {
  // Every mutating transaction takes the global commerce advisory lock first.
  const products = (await client.query<CatalogProduct>(`SELECT * FROM public.products WHERE id=ANY($1::uuid[]) AND NOT(id=ANY($2::uuid[])) ORDER BY id ${lock ? 'FOR UPDATE' : ''}`, [ids, reserved])).rows
  const options = (await client.query<ProductOption>(`SELECT * FROM public.product_options WHERE product_id=ANY($1::uuid[]) ORDER BY id ${lock ? 'FOR UPDATE' : ''}`, [ids])).rows
  const addons = (await client.query<ProductAddon>(`SELECT * FROM public.product_addons WHERE product_id=ANY($1::uuid[]) ORDER BY id ${lock ? 'FOR UPDATE' : ''}`, [ids])).rows
  const suppliers = (await client.query<Supplier>(`SELECT * FROM public.suppliers WHERE id=ANY($1::uuid[]) ORDER BY id ${lock ? 'FOR SHARE' : ''}`, [products.map(p => p.supplier_id).filter(Boolean)])).rows
  return { products, options, addons, suppliers }
}
export async function productDetail(id: string, admin = false) {
  return transaction(async client => {
    const data = await catalog(client, [uuid(id)])
    const product = data.products[0]
    if (!product || (!admin && !rowToProduct(product).isVisible)) throw new CommerceError('NOT_FOUND', '상품을 찾을 수 없습니다.', 404)
    return { ...(admin ? rowToProduct(product) : toPublicProduct(rowToProduct(product))), supplierId: product.supplier_id, supplier: data.suppliers[0] ?? null, requiresOptions: data.options.length > 0, options: data.options.filter(o => admin || o.is_active), addons: data.addons.filter(a => admin || a.is_active) }
  }, true)
}
export async function commerceLock(client: PoolClient) {
  // Serializes inventory mutations across instances, with row locks as a second guard.
  // This conservative first rollout can later use ordered per-SKU locks.
  await client.query('SELECT pg_advisory_xact_lock(20261115, 2)')
}
export async function saveProduct(input: Record<string, unknown>, id?: string) {
  const productId = id ? uuid(id) : randomUUID()
  if (reserved.includes(productId)) throw new CommerceError('RESERVED_PRODUCT', '시스템 상품은 수정할 수 없습니다.', 409)
  return transaction(async client => {
    await commerceLock(client)
    const existing = id ? (await client.query<CatalogProduct>('SELECT * FROM public.products WHERE id=$1 FOR UPDATE', [productId])).rows[0] : undefined
    if (id && !existing) throw new CommerceError('NOT_FOUND', '상품을 찾을 수 없습니다.', 404)
    const merged: Record<string, unknown> = { ...(existing ? rowToProduct(existing) : {}), ...input }
    text(merged.name, '상품명', 500)
    for (const key of ['originalPrice', 'livePrice', 'quantity']) integer(merged[key], key)
    const supplierId = input.supplierId === undefined ? existing?.supplier_id ?? null : input.supplierId === null ? null : uuid(input.supplierId)
    if (supplierId && !(await client.query('SELECT id FROM public.suppliers WHERE id=$1 AND is_active=true', [supplierId])).rowCount) throw new CommerceError('INVALID_SUPPLIER', '거래처를 확인해 주세요.')
    const row = productBodyToRow(merged)
    const previousOptions = (await client.query('SELECT id FROM public.product_options WHERE product_id=$1', [productId])).rows
    if (!previousOptions.length && Array.isArray(input.options) && input.options.length && (await client.query("SELECT 1 FROM public.order_items i JOIN public.orders o ON o.id=i.order_id WHERE i.product_id=$1 AND i.inventory_kind='product' AND o.commerce_version=2 AND o.inventory_state IN ('reserved','committed') LIMIT 1", [productId])).rowCount) throw new CommerceError('INVENTORY_MODE_LOCKED', '기존 주문을 처리한 뒤 옵션 상품으로 전환해 주세요.', 409)
    if (existing) await client.query('UPDATE public.products SET name=$2,image_url=$3,original_price=$4,live_price=$5,quantity=$6,specs=$7,is_live=$8,supplier_id=$9 WHERE id=$1', [productId, row.name, row.image_url, row.original_price, row.live_price, row.quantity, row.specs, row.is_live, supplierId])
    else await client.query('INSERT INTO public.products(id,name,image_url,original_price,live_price,quantity,specs,is_live,supplier_id,sort_order) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,(SELECT COALESCE(min(sort_order),0)-1 FROM public.products WHERE NOT(id=ANY($10::uuid[]))))', [productId, row.name, row.image_url, row.original_price, row.live_price, row.quantity, row.specs, row.is_live, supplierId, reserved])
    // Some existing databases have a separate description column; keep both formats aligned.
    const hasDescription = (await client.query("SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='products' AND column_name='description'")).rowCount
    if (hasDescription) await client.query('UPDATE public.products SET description=$2 WHERE id=$1', [productId, String(merged.description ?? '').trim()])
    for (const kind of ['options', 'addons'] as const) {
      if (input[kind] === undefined) continue
      const entries = input[kind]
      if (!Array.isArray(entries) || entries.length > 200) throw new CommerceError('INVALID_VARIANTS', '옵션/추가상품 목록을 확인해 주세요.')
      const table = kind === 'options' ? 'product_options' : 'product_addons'
      const seen = new Set<string>()
      // stock is the explicitly supplied available stock; reservations remain in the ledger.
      for (const entry of entries) {
        const item = object(entry); const itemId = item.id ? uuid(item.id) : randomUUID()
        if (seen.has(itemId)) throw new CommerceError('DUPLICATE_VARIANT', '옵션 식별자가 중복되었습니다.')
        seen.add(itemId)
        const current = (await client.query(`SELECT product_id FROM public.${table} WHERE id=$1 FOR UPDATE`, [itemId])).rows[0]
        if (current && current.product_id !== productId) throw new CommerceError('INVALID_VARIANT', '다른 상품의 옵션/추가상품입니다.')
        const stock = integer(item.stock, '재고')
        if (item.is_active !== undefined && typeof item.is_active !== 'boolean') throw new CommerceError('INVALID_ACTIVE', '활성 여부를 확인해 주세요.')
        const active = item.is_active !== false
        if (kind === 'options') await client.query('INSERT INTO public.product_options(id,product_id,option_name,option_value,additional_price,stock,is_active) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(id) DO UPDATE SET option_name=EXCLUDED.option_name,option_value=EXCLUDED.option_value,additional_price=EXCLUDED.additional_price,stock=EXCLUDED.stock,is_active=EXCLUDED.is_active', [itemId, productId, text(item.option_name, '옵션명'), text(item.option_value, '옵션값'), integer(item.additional_price, '추가금'), stock, active])
        else await client.query('INSERT INTO public.product_addons(id,product_id,addon_name,price,stock,is_active) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(id) DO UPDATE SET addon_name=EXCLUDED.addon_name,price=EXCLUDED.price,stock=EXCLUDED.stock,is_active=EXCLUDED.is_active', [itemId, productId, text(item.addon_name, '추가상품명'), integer(item.price, '추가상품 가격'), stock, active])
      }
      // Missing entries are retired, not physically deleted: order snapshots and FK stay intact.
      await client.query(`UPDATE public.${table} SET is_active=false WHERE product_id=$1 AND NOT(id=ANY($2::uuid[]))`, [productId, Array.from(seen)])
    }
    const allOptions = (await client.query('SELECT stock,is_active FROM public.product_options WHERE product_id=$1', [productId])).rows
    if (allOptions.length) {
      const totalStock = allOptions.filter(option => option.is_active).reduce((sum, option) => sum + option.stock, 0)
      integer(totalStock, '옵션 재고 합계')
      await client.query('UPDATE public.products SET quantity=$2 WHERE id=$1', [productId, totalStock])
    }
    return { id: productId }
  })
}

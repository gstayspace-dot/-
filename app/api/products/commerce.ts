import { NextResponse } from 'next/server'
import { BRAND_REGISTRY_PRODUCT_ID, PRODUCT_ADMIN_LIST_SELECT, PRODUCT_LIST_SELECT, PRODUCT_PUBLIC_SELECT, productBodyToRow, rowToProduct, supabase, toAdminListProduct, toPublicProduct, type DbProduct } from '@/lib/supabaseClient'
import { fallbackProducts } from '@/lib/fallbackProducts'
import { requireAdmin } from '@/lib/server/auth'
import { endpoint, body as readBody } from '@/lib/server/http'
import { productDetail, saveProduct } from '@/lib/server/catalog'
import { transaction } from '@/lib/server/db'

export async function GET(request: Request) {
  const includeHidden = new URL(request.url).searchParams.get('includeHidden') === 'true'
  const includeDetails = new URL(request.url).searchParams.get('includeDetails') === 'true'
  if (process.env.COMMERCE_V2_ENABLED === 'true') return endpoint(async () => {
    if (includeHidden) await requireAdmin(request)
    return transaction(async client => {
      const rows = (await client.query<DbProduct>('SELECT * FROM public.products WHERE id<>$1 AND id<>$2 AND id<>$3 ORDER BY sort_order ASC NULLS LAST,created_at DESC', [BRAND_REGISTRY_PRODUCT_ID, '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003'])).rows
      return rows.map(rowToProduct).filter(p => includeHidden || p.isVisible).map(p => includeHidden && !includeDetails ? toAdminListProduct(p) : toPublicProduct(p))
    }, true)
  })
  const selectColumns = includeHidden
    ? (includeDetails ? PRODUCT_PUBLIC_SELECT : PRODUCT_ADMIN_LIST_SELECT)
    : PRODUCT_LIST_SELECT
  const query = supabase
    .from('products')
    .select(selectColumns as '*')
    .order('sort_order', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false })

  const { data, error } = await query

  if (error) return NextResponse.json(fallbackProducts)
  const products = ((data ?? []) as unknown as DbProduct[])
    .filter(row => row.id !== BRAND_REGISTRY_PRODUCT_ID)
    .map(rowToProduct)
    .map(product => includeHidden && !includeDetails ? toAdminListProduct(product) : toPublicProduct(product))
    .filter(product => includeHidden || product.isVisible)
  const response = NextResponse.json(products.length > 0 ? products : fallbackProducts)
  response.headers.set('X-Product-Image-Mode', 'lazy-v1')
  response.headers.set('Cache-Control', 'no-store, max-age=0')
  if (includeHidden && !includeDetails) response.headers.set('X-Admin-List-Mode', 'compact-v1')
  return response
}

export async function POST(request: Request) {
  if (process.env.COMMERCE_V2_ENABLED === 'true') return endpoint(async () => {
    await requireAdmin(request)
    const saved = await saveProduct(await readBody(request, 12_000_000))
    return productDetail(saved.id, true)
  }, 201)
  const body = await request.json()
  const row = productBodyToRow(body)

  // 신규 상품은 기존 상품 순서를 유지하면서 목록 맨 앞에 추가한다.
  const { data: first } = await supabase
    .from('products')
    .select('sort_order')
    .neq('id', BRAND_REGISTRY_PRODUCT_ID)
    .neq('id', '00000000-0000-0000-0000-000000000002')
    .order('sort_order', { ascending: true, nullsFirst: false })
    .limit(1)
    .maybeSingle()
  const sortOrder = (first?.sort_order ?? 0) - 1

  const { data, error } = await supabase
    .from('products')
    .insert([{ ...row, id: crypto.randomUUID(), is_live: false, sort_order: sortOrder }] as unknown[])
    .select(PRODUCT_PUBLIC_SELECT)
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(rowToProduct(data as DbProduct), { status: 201 })
}

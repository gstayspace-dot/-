import { NextResponse } from 'next/server'
import { supabase, rowToProduct, productBodyToRow, PRODUCT_PUBLIC_SELECT, type DbProduct } from '@/lib/supabaseClient'
import { endpoint, body as readBody } from '@/lib/server/http'
import { requireAdmin } from '@/lib/server/auth'
import { productDetail, saveProduct } from '@/lib/server/catalog'
import { CommerceError } from '@/lib/commerce/errors'

export async function GET(
  _request: Request,
  { params }: { params: { id: string } },
) {
  if (process.env.COMMERCE_V2_ENABLED === 'true') return endpoint(async () => {
    const admin = new URL(_request.url).searchParams.get('includeHidden') === 'true'
    if (admin) await requireAdmin(_request)
    return productDetail(params.id, admin)
  })
  const { data, error } = await supabase
    .from('products')
    .select(PRODUCT_PUBLIC_SELECT)
    .eq('id', params.id)
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: error.code === 'PGRST116' ? 404 : 500 })
  return NextResponse.json(rowToProduct(data as DbProduct))
}

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } },
) {
  if (process.env.COMMERCE_V2_ENABLED === 'true') return endpoint(async () => {
    await requireAdmin(request)
    await saveProduct(await readBody(request, 12_000_000), params.id)
    return productDetail(params.id, true)
  })
  const body = await request.json()
  if (Object.keys(body).length === 1 && typeof body.isVisible === 'boolean') {
    const { data: current, error: readError } = await supabase
      .from('products')
      .select(PRODUCT_PUBLIC_SELECT)
      .eq('id', params.id)
      .single()

    if (readError) return NextResponse.json({ error: readError.message }, { status: readError.code === 'PGRST116' ? 404 : 500 })

    const currentProduct = rowToProduct(current as DbProduct)
    const { data, error } = await supabase
      .from('products')
      .update(productBodyToRow({ ...currentProduct, isVisible: body.isVisible }) as Record<string, unknown>)
      .eq('id', params.id)
      .select(PRODUCT_PUBLIC_SELECT)
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: error.code === 'PGRST116' ? 404 : 500 })
    return NextResponse.json(rowToProduct(data as DbProduct))
  }
  const { data, error } = await supabase
    .from('products')
    .update(productBodyToRow(body) as Record<string, unknown>)
    .eq('id', params.id)
    .select(PRODUCT_PUBLIC_SELECT)
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: error.code === 'PGRST116' ? 404 : 500 })
  return NextResponse.json(rowToProduct(data as DbProduct))
}

export async function DELETE(
  _request: Request,
  { params }: { params: { id: string } },
) {
  if (process.env.COMMERCE_V2_ENABLED === 'true') return endpoint(async () => {
    await requireAdmin(_request)
    throw new CommerceError('PRODUCT_ARCHIVE_REQUIRED', '주문 이력 보존을 위해 상품 숨김을 사용해 주세요.', 409)
  })
  const { error } = await supabase
    .from('products')
    .delete()
    .eq('id', params.id)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

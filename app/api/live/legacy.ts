import { NextResponse } from 'next/server'
import { BRAND_REGISTRY_PRODUCT_ID, CATEGORY_REGISTRY_PRODUCT_ID, PRODUCT_META_REGISTRY_PRODUCT_ID, supabase, rowToProduct, PRODUCT_PUBLIC_SELECT, toPublicProduct, type DbProduct } from '@/lib/supabaseClient'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any

type CompactLiveRow = {
  id: string
  name: string
  live_price: number
  is_live: boolean
  created_at: string
  sort_order: number | null
}

export async function GET(request: Request) {
  const searchParams = new URL(request.url).searchParams
  const compact = searchParams.get('compact') === 'true' || searchParams.get('listOnly') === 'true'
  const selectColumns = compact
    ? 'id,name,live_price,is_live,created_at,sort_order'
    : PRODUCT_PUBLIC_SELECT
  const { data, error } = await db
    .from('products')
    .select(selectColumns)
    .eq('is_live', true)
    .neq('id', BRAND_REGISTRY_PRODUCT_ID)
    .neq('id', CATEGORY_REGISTRY_PRODUCT_ID)
    .neq('id', PRODUCT_META_REGISTRY_PRODUCT_ID)
    .order('sort_order', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false })
  if (error) return NextResponse.json({ products: [] }, { status: 500 })
  const products = compact
    ? ((data ?? []) as CompactLiveRow[]).map(row => ({
      id: row.id,
      name: row.name,
      livePrice: row.live_price,
      isLive: row.is_live,
      createdAt: row.created_at,
      sortOrder: row.sort_order,
    }))
    : ((data ?? []) as DbProduct[])
      .map(rowToProduct)
      .map(toPublicProduct)
  const response = NextResponse.json({ products })
  response.headers.set('Cache-Control', 'no-store, max-age=0')
  return response
}

export async function POST(request: Request) {
  const { productId } = await request.json()

  const { data: product } = await db.from('products').select('id').eq('id', productId).single()
  if (!product) return NextResponse.json({ error: 'Product not found' }, { status: 404 })

  const { error } = await db.from('products').update({ is_live: true }).eq('id', productId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true, productId })
}

export async function DELETE(request: Request) {
  try {
    const body = await request.json()
    if (body?.productId) {
      await db.from('products').update({ is_live: false }).eq('id', body.productId)
    } else {
      await db.from('products').update({ is_live: false }).eq('is_live', true)
    }
  } catch {
    await db.from('products').update({ is_live: false }).eq('is_live', true)
  }
  return NextResponse.json({ success: true })
}

import { endpoint, body as readBody } from '@/lib/server/http'
import { requireAdmin } from '@/lib/server/auth'
import { liveProducts, setLiveProduct } from '@/lib/server/catalog-operations'
import { NextResponse } from 'next/server'
import { BRAND_REGISTRY_PRODUCT_ID, supabase, rowToProduct, PRODUCT_PUBLIC_SELECT, toPublicProduct, type DbProduct } from '@/lib/supabaseClient'
import { fallbackProducts } from '@/lib/fallbackProducts'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any

export async function GET() {
  if (process.env.COMMERCE_V2_ENABLED === 'true') return endpoint(liveProducts)
  const { data, error } = await db.from('products').select(PRODUCT_PUBLIC_SELECT).eq('is_live', true)
  if (error) return NextResponse.json({ products: fallbackProducts.filter(product => product.isLive) })
  const products = ((data ?? []) as DbProduct[]).filter(row => row.id !== BRAND_REGISTRY_PRODUCT_ID).map(rowToProduct).map(toPublicProduct)
  const response = NextResponse.json({ products: products.length > 0 ? products : fallbackProducts.filter(product => product.isLive) })
  response.headers.set('Cache-Control', 'no-store, max-age=0')
  return response
}

export async function POST(request: Request) {
  if (process.env.COMMERCE_V2_ENABLED === 'true') return endpoint(async () => { await requireAdmin(request); return setLiveProduct(await readBody(request), true) })
  const { productId } = await request.json()

  const { data: product } = await db.from('products').select('id').eq('id', productId).single()
  if (!product) return NextResponse.json({ error: 'Product not found' }, { status: 404 })

  const { error } = await db.from('products').update({ is_live: true }).eq('id', productId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true, productId })
}

export async function DELETE(request: Request) {
  if (process.env.COMMERCE_V2_ENABLED === 'true') return endpoint(async () => { await requireAdmin(request); return setLiveProduct(await readBody(request), false) })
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

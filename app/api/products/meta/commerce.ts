import { NextResponse } from 'next/server'
import { BRAND_REGISTRY_PRODUCT_ID, CATEGORY_REGISTRY_PRODUCT_ID, parseProductMeta, supabase } from '@/lib/supabaseClient'
import { catalogMeta } from '@/lib/server/catalog-meta'
import { endpoint } from '@/lib/server/http'

export const dynamic = 'force-dynamic'

export async function GET() {
  if (process.env.COMMERCE_V2_ENABLED === 'true') return endpoint(catalogMeta)
  const { data, error } = await supabase
    .from('products')
    .select('id,specs')
    .neq('id', BRAND_REGISTRY_PRODUCT_ID)
    .neq('id', CATEGORY_REGISTRY_PRODUCT_ID)

  if (error) return NextResponse.json({ meta: [] }, { status: 200 })
  const meta = ((data ?? []) as Array<{ id: string; specs?: string | null }>).map(row => ({
    id: row.id,
    ...parseProductMeta(row.specs),
  }))
  const response = NextResponse.json({ meta })
  response.headers.set('Cache-Control', 'no-store, max-age=0')
  return response
}

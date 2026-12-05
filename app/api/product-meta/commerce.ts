import { NextResponse } from 'next/server'
import { BRAND_REGISTRY_PRODUCT_ID, CATEGORY_REGISTRY_PRODUCT_ID, parseProductMeta, supabase } from '@/lib/supabaseClient'
import { catalogMeta } from '@/lib/server/catalog-meta'
import { endpoint } from '@/lib/server/http'

export const dynamic = 'force-dynamic'

const BRAND_REGISTRY_PREFIX = '[[BRAND_REGISTRY]]\n'
const CATEGORY_REGISTRY_PREFIX = '[[CATEGORY_REGISTRY]]\n'

function parseRegistry(specs: string | null | undefined, prefix: string) {
  if (!specs?.startsWith(prefix)) return []
  try {
    const parsed = JSON.parse(specs.slice(prefix.length))
    return Array.isArray(parsed) ? parsed.map(item => String(item).trim()).filter(Boolean) : []
  } catch {
    return []
  }
}

export async function GET() {
  if (process.env.COMMERCE_V2_ENABLED === 'true') return endpoint(catalogMeta)
  const [{ data: rows }, { data: brandRegistry }, { data: categoryRegistry }] = await Promise.all([
    supabase
      .from('products')
      .select('id,specs')
      .neq('id', BRAND_REGISTRY_PRODUCT_ID)
      .neq('id', CATEGORY_REGISTRY_PRODUCT_ID)
      .order('created_at', { ascending: false }),
    supabase
      .from('products')
      .select('specs')
      .eq('id', BRAND_REGISTRY_PRODUCT_ID)
      .maybeSingle(),
    supabase
      .from('products')
      .select('specs')
      .eq('id', CATEGORY_REGISTRY_PRODUCT_ID)
      .maybeSingle(),
  ])

  const typedRows = (rows ?? []) as Array<{ id: string; specs?: string | null }>
  const meta = typedRows
    .map(row => ({ id: row.id, ...parseProductMeta(row.specs) }))
    .filter(item => item.brand || item.category || item.isVisible === false)
  const brands = new Set(parseRegistry((brandRegistry as { specs?: string | null } | null)?.specs, BRAND_REGISTRY_PREFIX))
  const categories = new Set(parseRegistry((categoryRegistry as { specs?: string | null } | null)?.specs, CATEGORY_REGISTRY_PREFIX))
  for (const item of meta) {
    if (item.brand) brands.add(item.brand)
    if (item.category) categories.add(item.category)
  }
  const response = NextResponse.json({
    meta,
    brands: Array.from(brands).sort((a, b) => a.localeCompare(b, 'ko-KR')),
    categories: Array.from(categories).sort((a, b) => a.localeCompare(b, 'ko-KR')),
  })
  response.headers.set('Cache-Control', 'no-store, max-age=0')
  return response
}

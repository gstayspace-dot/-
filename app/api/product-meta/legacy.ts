import { NextResponse } from 'next/server'
import { BRAND_REGISTRY_PRODUCT_ID, CATEGORY_REGISTRY_PRODUCT_ID, PRODUCT_META_REGISTRY_PRODUCT_ID, parseProductMeta, readProductMetaRegistry, supabase } from '@/lib/supabaseClient'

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

export async function GET(request: Request) {
  const searchParams = new URL(request.url).searchParams
  const registryOnly = searchParams.get('registryOnly') === 'true'
  const scanProducts = !registryOnly && searchParams.get('scan') === 'true'
  const [{ data: rows }, productMetaRegistry, { data: brandRegistry }, { data: categoryRegistry }] = await Promise.all([
    scanProducts
      ? supabase
        .from('products')
        .select('id,specs')
        .neq('id', BRAND_REGISTRY_PRODUCT_ID)
        .neq('id', CATEGORY_REGISTRY_PRODUCT_ID)
        .neq('id', PRODUCT_META_REGISTRY_PRODUCT_ID)
        .order('created_at', { ascending: false })
      : Promise.resolve({ data: [] }),
    readProductMetaRegistry(),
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
    .filter(item => item.brand || item.category || item.isVisible === false || item.isBest)
  const registryMeta = Object.entries(productMetaRegistry)
    .map(([id, value]) => ({ id, ...value }))
    .filter(item => item.brand || item.category || item.isVisible === false || item.isBest)
  const metaById = new Map([...registryMeta, ...meta].map(item => [item.id, item]))
  const brands = new Set(parseRegistry((brandRegistry as { specs?: string | null } | null)?.specs, BRAND_REGISTRY_PREFIX))
  const categories = new Set(parseRegistry((categoryRegistry as { specs?: string | null } | null)?.specs, CATEGORY_REGISTRY_PREFIX))
  for (const item of Array.from(metaById.values())) {
    if (item.brand) brands.add(item.brand)
    if (item.category) categories.add(item.category)
  }
  const response = NextResponse.json({
    meta: Array.from(metaById.values()),
    brands: Array.from(brands).sort((a, b) => a.localeCompare(b, 'ko-KR')),
    categories: Array.from(categories).sort((a, b) => a.localeCompare(b, 'ko-KR')),
  })
  response.headers.set('Cache-Control', 'no-store, max-age=0')
  return response
}

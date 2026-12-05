import { endpoint, body as readBody } from '@/lib/server/http'
import { requireAdmin } from '@/lib/server/auth'
import { registryValues } from '@/lib/server/catalog-operations'
import { NextResponse } from 'next/server'
import {
  BRAND_REGISTRY_PRODUCT_ID,
  BRAND_REGISTRY_PRODUCT_NAME,
  PRODUCT_PUBLIC_SELECT,
  rowToProduct,
  supabase,
  type DbProduct,
} from '@/lib/supabaseClient'

const BRAND_REGISTRY_PREFIX = '[[BRAND_REGISTRY]]\n'

function parseRegistry(specs: string | null | undefined): string[] {
  if (!specs?.startsWith(BRAND_REGISTRY_PREFIX)) return []
  try {
    const parsed = JSON.parse(specs.slice(BRAND_REGISTRY_PREFIX.length))
    if (!Array.isArray(parsed)) return []
    return parsed.map(item => String(item).trim()).filter(Boolean)
  } catch {
    return []
  }
}

function normalizeBrands(brands: string[]) {
  return Array.from(new Set(brands.map(brand => brand.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'ko-KR'))
}

async function getRegistryBrands() {
  const { data } = await supabase
    .from('products')
    .select('specs')
    .eq('id', BRAND_REGISTRY_PRODUCT_ID)
    .maybeSingle()

  return parseRegistry((data as { specs?: string | null } | null)?.specs)
}

async function getProductBrands() {
  const { data } = await supabase
    .from('products')
    .select(PRODUCT_PUBLIC_SELECT)
    .neq('id', BRAND_REGISTRY_PRODUCT_ID)

  return ((data ?? []) as DbProduct[])
    .map(rowToProduct)
    .map(product => product.brand)
    .filter(Boolean)
}

async function saveRegistryBrands(brands: string[]) {
  const specs = `${BRAND_REGISTRY_PREFIX}${JSON.stringify(normalizeBrands(brands))}`
  const { error } = await supabase
    .from('products')
    .upsert({
      id: BRAND_REGISTRY_PRODUCT_ID,
      name: BRAND_REGISTRY_PRODUCT_NAME,
      image_url: '',
      original_price: 0,
      live_price: 0,
      quantity: 0,
      specs,
      is_live: false,
      sort_order: 999999,
    })

  return error
}

export async function GET() {
  if (process.env.COMMERCE_V2_ENABLED === 'true') return endpoint(() => registryValues('brand', 'read'))
  const brands = normalizeBrands([
    ...await getRegistryBrands(),
    ...await getProductBrands(),
  ])
  return NextResponse.json({ brands })
}

export async function POST(request: Request) {
  if (process.env.COMMERCE_V2_ENABLED === 'true') return endpoint(async () => { await requireAdmin(request); return registryValues('brand', 'add', (await readBody(request)).brand) }, 201)
  const body = await request.json()
  const brand = String(body.brand ?? '').trim()
  if (!brand) return NextResponse.json({ error: '브랜드명을 입력하세요.' }, { status: 400 })

  const brands = normalizeBrands([...await getRegistryBrands(), brand])
  const error = await saveRegistryBrands(brands)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ brands }, { status: 201 })
}

export async function DELETE(request: Request) {
  if (process.env.COMMERCE_V2_ENABLED === 'true') return endpoint(async () => { await requireAdmin(request); return registryValues('brand', 'remove', (await readBody(request)).brand) })
  const body = await request.json()
  const brand = String(body.brand ?? '').trim()
  if (!brand) return NextResponse.json({ error: '브랜드명을 입력하세요.' }, { status: 400 })

  const usedBrands = await getProductBrands()
  if (usedBrands.includes(brand)) {
    return NextResponse.json({ error: '이미 상품에 사용 중인 브랜드는 삭제할 수 없습니다.' }, { status: 409 })
  }

  const brands = normalizeBrands((await getRegistryBrands()).filter(item => item !== brand))
  const error = await saveRegistryBrands(brands)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ brands })
}

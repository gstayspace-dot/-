import { endpoint, body as readBody } from '@/lib/server/http'
import { requireAdmin } from '@/lib/server/auth'
import { registryValues } from '@/lib/server/catalog-operations'
import { NextResponse } from 'next/server'
import {
  CATEGORY_REGISTRY_PRODUCT_ID,
  CATEGORY_REGISTRY_PRODUCT_NAME,
  rowToProduct,
  supabase,
} from '@/lib/supabaseClient'

const CATEGORY_REGISTRY_PREFIX = '[[CATEGORY_REGISTRY]]\n'

function normalize(values: string[]) {
  return Array.from(new Set(values.map(value => value.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'ko-KR'))
}

function parseRegistry(specs: string | null | undefined) {
  if (!specs?.startsWith(CATEGORY_REGISTRY_PREFIX)) return []
  try {
    const parsed = JSON.parse(specs.slice(CATEGORY_REGISTRY_PREFIX.length))
    return Array.isArray(parsed) ? parsed.map(item => String(item)) : []
  } catch {
    return []
  }
}

async function getRegistry() {
  const { data } = await supabase.from('products').select('specs').eq('id', CATEGORY_REGISTRY_PRODUCT_ID).maybeSingle()
  return parseRegistry((data as { specs?: string | null } | null)?.specs)
}

async function getUsedCategories() {
  const { data } = await supabase
    .from('products')
    .select('specs')
    .neq('id', CATEGORY_REGISTRY_PRODUCT_ID)
    .like('specs', '%[[PRODUCT_CATEGORY]]%')
  return ((data ?? []) as Array<{ specs?: string | null }>)
    .map(row => rowToProduct({
      id: '', name: '', image_url: '', original_price: 0, live_price: 0, quantity: 0,
      specs: row.specs, is_live: false, created_at: '', sort_order: null,
    }).category)
    .filter(Boolean)
}

async function saveRegistry(categories: string[]) {
  return supabase.from('products').upsert({
    id: CATEGORY_REGISTRY_PRODUCT_ID,
    name: CATEGORY_REGISTRY_PRODUCT_NAME,
    image_url: '',
    original_price: 0,
    live_price: 0,
    quantity: 0,
    specs: `${CATEGORY_REGISTRY_PREFIX}${JSON.stringify(normalize(categories))}`,
    is_live: false,
    sort_order: 999998,
  })
}

export async function GET() {
  if (process.env.COMMERCE_V2_ENABLED === 'true') return endpoint(() => registryValues('category', 'read'))
  const registry = await getRegistry()
  const categories = normalize([...registry, ...await getUsedCategories()])
  if (categories.length !== registry.length) await saveRegistry(categories)
  return NextResponse.json({ categories })
}

export async function POST(request: Request) {
  if (process.env.COMMERCE_V2_ENABLED === 'true') return endpoint(async () => { await requireAdmin(request); return registryValues('category', 'add', (await readBody(request)).category) }, 201)
  const body = await request.json()
  const category = String(body.category ?? '').trim()
  if (!category) return NextResponse.json({ error: '카테고리명을 입력하세요.' }, { status: 400 })
  const categories = normalize([...await getRegistry(), ...await getUsedCategories(), category])
  const { error } = await saveRegistry(categories)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ categories }, { status: 201 })
}

export async function DELETE(request: Request) {
  if (process.env.COMMERCE_V2_ENABLED === 'true') return endpoint(async () => { await requireAdmin(request); return registryValues('category', 'remove', (await readBody(request)).category) })
  const body = await request.json()
  const category = String(body.category ?? '').trim()
  if (!category) return NextResponse.json({ error: '카테고리명을 입력하세요.' }, { status: 400 })
  if ((await getUsedCategories()).includes(category)) {
    return NextResponse.json({ error: '상품에서 사용 중인 카테고리는 삭제할 수 없습니다.' }, { status: 409 })
  }
  const categories = normalize((await getRegistry()).filter(item => item !== category))
  const { error } = await saveRegistry(categories)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ categories })
}

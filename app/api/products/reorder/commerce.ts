import { endpoint, body as readBody } from '@/lib/server/http'
import { requireAdmin } from '@/lib/server/auth'
import { reorderProducts } from '@/lib/server/catalog-operations'
import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabaseClient'

// 전체 상품 노출 순서를 한 번에 저장한다.
// body: { orderedIds: string[] } — 화면에 보이는 순서대로 정렬된 상품 id 배열
export async function POST(request: Request) {
  if (process.env.COMMERCE_V2_ENABLED === 'true') return endpoint(async () => { await requireAdmin(request); return reorderProducts(await readBody(request)) })
  const body = (await request.json()) as {
    updates?: unknown
    orderedIds?: unknown
    productId?: unknown
    targetIndex?: unknown
  }

  if (typeof body.productId === 'string' && Number.isInteger(body.targetIndex)) {
    const { data: rows, error: readError } = await supabase
      .from('products')
      .select('id,sort_order')
      .neq('id', '00000000-0000-0000-0000-000000000001')
      .neq('id', '00000000-0000-0000-0000-000000000002')
      .order('sort_order', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false })
    if (readError) return NextResponse.json({ error: readError.message }, { status: 500 })

    const ordered = (rows ?? []).map(row => row.id)
    const fromIndex = ordered.indexOf(body.productId)
    const targetIndex = Math.max(0, Math.min(Number(body.targetIndex), ordered.length - 1))
    if (fromIndex < 0) return NextResponse.json({ error: 'Product not found' }, { status: 404 })
    if (fromIndex !== targetIndex) {
      const [moved] = ordered.splice(fromIndex, 1)
      ordered.splice(targetIndex, 0, moved)
      const start = Math.min(fromIndex, targetIndex)
      const end = Math.max(fromIndex, targetIndex)
      const results = await Promise.all(
        ordered.slice(start, end + 1).map((id, offset) =>
          supabase.from('products').update({ sort_order: start + offset }).eq('id', id),
        ),
      )
      const failed = results.find(result => result.error)
      if (failed?.error) return NextResponse.json({ error: failed.error.message }, { status: 500 })
    }
    return NextResponse.json({ success: true })
  }

  if (Array.isArray(body.updates)) {
    const updates = body.updates.filter(
      (item): item is { id: string; sortOrder: number } =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as { id?: unknown }).id === 'string' &&
        Number.isInteger((item as { sortOrder?: unknown }).sortOrder) &&
        (item as { sortOrder: number }).sortOrder >= 0,
    )

    if (updates.length !== body.updates.length || updates.length === 0) {
      return NextResponse.json({ error: 'updates must contain valid id and sortOrder values' }, { status: 400 })
    }

    const results = await Promise.all(
      updates.map(({ id, sortOrder }) =>
        supabase.from('products').update({ sort_order: sortOrder }).eq('id', id),
      ),
    )
    const failed = results.find(r => r.error)
    if (failed?.error) return NextResponse.json({ error: failed.error.message }, { status: 500 })
    return NextResponse.json({ success: true })
  }

  const { orderedIds } = body
  if (!Array.isArray(orderedIds) || orderedIds.some(id => typeof id !== 'string')) {
    return NextResponse.json({ error: 'orderedIds must be an array of strings' }, { status: 400 })
  }

  // 각 상품의 sort_order 를 배열 인덱스로 갱신
  const results = await Promise.all(
    (orderedIds as string[]).map((id, index) =>
      supabase.from('products').update({ sort_order: index }).eq('id', id),
    ),
  )

  const failed = results.find(r => r.error)
  if (failed?.error) return NextResponse.json({ error: failed.error.message }, { status: 500 })

  return NextResponse.json({ success: true })
}

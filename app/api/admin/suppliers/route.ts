import { NextRequest, NextResponse } from 'next/server'
import { receiptAdmin } from '@/lib/receipt-admin-auth'
import { receiptDb } from '@/lib/receipt-db'
import { loadShippingSuppliers } from '@/lib/shipping-server'
export const dynamic = 'force-dynamic'
export async function GET(request: NextRequest) {
  if (!(await receiptAdmin(request))) return NextResponse.json({ error: '관리자로 다시 로그인해주세요.' }, { status: 401 })
  try { return NextResponse.json({ suppliers: await loadShippingSuppliers() }, { headers: { 'Cache-Control': 'no-store' } }) }
  catch { return NextResponse.json({ error: '배송처를 불러오지 못했습니다.' }, { status: 503 }) }
}
async function save(request: NextRequest, update: boolean) {
  if (!(await receiptAdmin(request))) return NextResponse.json({ error: '관리자로 다시 로그인해주세요.' }, { status: 401 })
  const db = receiptDb()
  if (!db) return NextResponse.json({ error: '배송처 설정이 준비되지 않았습니다.' }, { status: 503 })
  let body
  try { body = await request.json() } catch { return NextResponse.json({ error: '입력값을 확인해주세요.' }, { status: 400 }) }
  const name = typeof body?.name === 'string' ? body.name.trim() : ''
  const fee = body?.shippingFee ?? 4000
  if (!name || name.length > 100 || !Number.isSafeInteger(fee) || fee < 0 || fee > 1000000 || (update && !/^[0-9a-f-]{36}$/i.test(body.id ?? ''))) return NextResponse.json({ error: '배송처명과 배송비를 확인해주세요.' }, { status: 400 })
  const row = { name, shipping_fee: fee, free_shipping_threshold: 50000 }
  const query = update ? db.from('suppliers').update(row).eq('id', body.id) : db.from('suppliers').insert(row)
  const { data, error } = await query.select('id,name,free_shipping_threshold,shipping_fee').single()
  if (error) return NextResponse.json({ error: error.code === '23505' ? '이미 등록된 배송처명입니다.' : '배송처 저장에 실패했습니다.' }, { status: 409 })
  return NextResponse.json(data, { status: update ? 200 : 201 })
}
export const POST = (request: NextRequest) => save(request, false)
export const PATCH = (request: NextRequest) => save(request, true)

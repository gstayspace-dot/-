import { NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/server/auth'
import { CommerceError } from '@/lib/commerce/errors'
import { loadShopDesign, saveShopDesign } from '@/lib/shop-design-server'
import { designMode } from '@/lib/shop-design'
export const dynamic = 'force-dynamic'
function failure(error: unknown) { return NextResponse.json({ error: error instanceof Error ? error.message : '설정을 확인해주세요.' }, { status: error instanceof CommerceError ? error.status : 503 }) }
export async function GET(request: Request) {
  try { await requireAdmin(request); return NextResponse.json(await loadShopDesign(true), { headers: { 'Cache-Control': 'no-store' } }) } catch (error) { return failure(error) }
}
export async function POST(request: Request) {
  try {
    const session = await requireAdmin(request)
    const body = await request.json()
    if (!designMode(body.mode) || !Number.isSafeInteger(body.revision) || body.revision < 0 || body.revision > 2147483645) return NextResponse.json({ error: '디자인 모드와 버전을 확인해주세요.' }, { status: 400 })
    const saved = await saveShopDesign(body.mode, body.revision, session.username)
    if (!saved) return NextResponse.json({ error: '다른 관리자가 설정을 변경했습니다. 다시 불러온 뒤 적용해주세요.' }, { status: 409 })
    return NextResponse.json(saved, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) { return failure(error) }
}

import { NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/server/auth'
import { CommerceError } from '@/lib/commerce/errors'
import { loadShopDesign, saveShopDesign } from '@/lib/shop-design-server'
import { designChange, SETTINGS_HEADERS } from '@/lib/shop-design-security'
export const dynamic = 'force-dynamic'
function failure(error: unknown) {
  if (error instanceof CommerceError) return NextResponse.json({ error: error.message, code: error.code }, { status: error.status, headers: SETTINGS_HEADERS })
  console.error('storefront_design_request_failed', { code: 'SETTINGS_UNAVAILABLE' })
  return NextResponse.json({ error: '설정을 처리하지 못했습니다. 잠시 후 다시 시도해주세요.', code: 'SETTINGS_UNAVAILABLE' }, { status: 503, headers: SETTINGS_HEADERS })
}
export async function GET(request: Request) {
  try { await requireAdmin(request, true); return NextResponse.json(await loadShopDesign(true), { headers: SETTINGS_HEADERS }) } catch (error) { return failure(error) }
}
export async function POST(request: Request) {
  try {
    const session = await requireAdmin(request, true)
    const body = await designChange(request)
    const saved = await saveShopDesign(body.mode, body.revision, session.username)
    if (!saved) throw new CommerceError('CONCURRENT_UPDATE', '다른 관리자가 설정을 변경했습니다. 다시 불러온 뒤 적용해주세요.', 409)
    console.info('storefront_design_changed', { actor: session.username, previousRevision: body.revision, revision: saved.revision, mode: saved.mode, updatedAt: saved.updatedAt })
    return NextResponse.json(saved, { headers: SETTINGS_HEADERS })
  } catch (error) { return failure(error) }
}

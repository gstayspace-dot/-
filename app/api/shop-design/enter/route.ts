import { NextRequest, NextResponse } from 'next/server'
import { readShopDesign } from '@/lib/shop-design-server'
import { ENTRY_COOKIE, safeShopReturn } from '@/lib/shop-design'
import { sameOrigin } from '@/lib/server/auth'
export async function POST(request: NextRequest) {
  try { sameOrigin(request) } catch { return NextResponse.json({ error: '허용되지 않은 요청입니다.' }, { status: 403 }) }
  const config = await readShopDesign()
  const data = await request.formData()
  const response = new NextResponse(null, { status: 303, headers: { Location: safeShopReturn(data.get('returnTo')) } })
  response.cookies.set(ENTRY_COOKIE, String(config.revision), { httpOnly: true, secure: request.nextUrl.protocol === 'https:', sameSite: 'lax', path: '/', maxAge: 60 * 60 * 12 })
  response.headers.set('Cache-Control','no-store')
  return response
}

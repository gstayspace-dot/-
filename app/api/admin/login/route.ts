import { timingSafeEqual } from 'node:crypto'
import { findAdminAccount } from '@/lib/store'
import { issueAdminSession } from '@/lib/admin-session'
import { endpoint, body } from '@/lib/server/http'
import { sameOrigin } from '@/lib/server/auth'
import { CommerceError } from '@/lib/commerce/errors'
function equal(a: string, b: string) {
  const x = Buffer.from(a); const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}
export async function POST(request: Request) {
  let token = ''; let role: 'super' | 'sub' = 'sub'
  const response = await endpoint(async () => {
    sameOrigin(request)
    if (!process.env.ADMIN_USERNAME || !process.env.ADMIN_PASSWORD || (process.env.ADMIN_SESSION_SECRET?.length ?? 0) < 32) throw new CommerceError('AUTH_NOT_CONFIGURED', '관리자 서버 인증 설정이 필요합니다.', 503)
    const input = await body(request)
    const username = typeof input.username === 'string' ? input.username : ''
    const password = typeof input.password === 'string' ? input.password : ''
    if (equal(username, process.env.ADMIN_USERNAME) && equal(password, process.env.ADMIN_PASSWORD)) role = 'super'
    else {
      const account = findAdminAccount(username)
      if (!account || !equal(password, account.password)) throw new CommerceError('UNAUTHORIZED', '아이디 또는 비밀번호가 올바르지 않습니다.', 401)
    }
    token = await issueAdminSession(username, role)
    return { success: true }
  })
  if (token) {
    const options = { httpOnly: true, secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 8 * 3600, sameSite: 'lax' as const }
    response.cookies.set('admin_token', token, options)
    response.cookies.set('admin_role', role, { ...options, httpOnly: false })
  }
  return response
}

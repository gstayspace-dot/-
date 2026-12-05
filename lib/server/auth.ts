import 'server-only'
import { verifyAdminSession } from '../admin-session'
import { CommerceError } from '../commerce/errors'
export function sameOrigin(request: Request) {
  const origin = request.headers.get('origin')
  const allowed = [new URL(request.url).origin]
  if (process.env.NEXT_PUBLIC_APP_URL) allowed.push(new URL(process.env.NEXT_PUBLIC_APP_URL).origin)
  for (const configured of (process.env.ADMIN_ALLOWED_ORIGINS ?? '').split(',').filter(Boolean)) allowed.push(new URL(configured.trim()).origin)
  if ((origin && !allowed.includes(origin)) || request.headers.get('sec-fetch-site') === 'cross-site') throw new CommerceError('CROSS_ORIGIN', '허용되지 않은 요청입니다.', 403)
}
export async function requireAdmin(request: Request, superOnly = false) {
  if (!['GET', 'HEAD'].includes(request.method)) sameOrigin(request)
  const token = request.headers.get('cookie')?.split(';').map(c => c.trim()).find(c => c.startsWith('admin_token='))?.slice('admin_token='.length)
  const session = await verifyAdminSession(token)
  if (!session) throw new CommerceError('UNAUTHORIZED', '관리자 로그인이 필요합니다.', 401)
  if (superOnly && session.role !== 'super') throw new CommerceError('FORBIDDEN', '최고 관리자 권한이 필요합니다.', 403)
  return session
}

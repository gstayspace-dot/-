import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

import { verifyAdminSession } from '@/lib/admin-session'

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (pathname === '/shop') {
    const group = request.nextUrl.searchParams.get('group')
    const legacyShopping = group === 'live' || group === 'general' || request.nextUrl.searchParams.get('view') === 'live'
    if (['GET', 'HEAD'].includes(request.method) && !legacyShopping) {
      const target = new URL('https://xn--oi2bm5bw2c73c.com/')
      target.search = request.nextUrl.search
      const response = NextResponse.redirect(target, 301)
      response.headers.set('Cache-Control', 'public, max-age=300')
      return response
    }
    const response = NextResponse.next()
    response.headers.set('X-Robots-Tag', 'noindex, follow')
    return response
  }

  if (pathname === '/admin/login' || pathname === '/api/admin/login') return NextResponse.next()

  const mutation = !['GET', 'HEAD', 'OPTIONS'].includes(request.method)
  const protectedApi = pathname.startsWith('/api/admin/') || (mutation && /^\/api\/(products(?:\/|$)|brands(?:\/|$)|categories(?:\/|$)|product-meta(?:\/|$)|live(?:\/|$))/.test(pathname))
  if (pathname.startsWith('/admin') || protectedApi) {
    const session = await verifyAdminSession(request.cookies.get('admin_token')?.value)
    if (!session) {
      if (protectedApi) return NextResponse.json({ error: '관리자 로그인이 필요합니다.' }, { status: 401 })
      const url = new URL('/admin/login', request.url)
      url.searchParams.set('from', pathname)
      return NextResponse.redirect(url)
    }
    if ((pathname === '/admin/design' || pathname.startsWith('/admin/design/')) && session.role !== 'super') {
      return new NextResponse('최고 관리자 권한이 필요합니다.', { status: 403, headers: { 'Cache-Control': 'no-store' } })
    }
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/shop', '/admin/:path*', '/api/admin/:path*', '/api/products/:path*', '/api/brands/:path*', '/api/categories/:path*', '/api/product-meta/:path*', '/api/live/:path*'],
}

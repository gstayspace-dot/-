import { setTrafficEntry } from '@/lib/marketing/traffic-server'
import { NextRequest, NextResponse } from 'next/server'
import { context, marketingEnabled, setContext } from '@/lib/marketing/server'
export const dynamic = 'force-dynamic'
export function GET(request: NextRequest) {
  const response = new NextResponse(null, { status: 302, headers: { Location: '/' } })
  response.headers.set('Cache-Control', 'private, no-store')
  response.headers.set('Referrer-Policy', 'no-referrer')
  if (marketingEnabled()) { setContext(response, context(request, null)); setTrafficEntry(response, request) }
  return response
}

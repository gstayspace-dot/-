import { NextResponse } from 'next/server'
export const dynamic = 'force-dynamic'
export function GET() {
  return NextResponse.json({ ok: true, release: process.env.RELEASE_ID ?? 'local', commerceEnabled: process.env.COMMERCE_V2_ENABLED === 'true' }, { headers: { 'Cache-Control': 'no-store' } })
}

import { NextResponse } from 'next/server'
import { readProductMetaRegistry } from '@/lib/supabaseClient'

export const dynamic = 'force-dynamic'

export async function GET() {
  const registry = await readProductMetaRegistry()
  const meta = Object.entries(registry).map(([id, value]) => ({ id, ...value }))
  const response = NextResponse.json({ meta })
  response.headers.set('Cache-Control', 'no-store, max-age=0')
  return response
}

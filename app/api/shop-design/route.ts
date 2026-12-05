import { NextResponse } from 'next/server'
import { readShopDesign } from '@/lib/shop-design-server'
export const dynamic = 'force-dynamic'
export async function GET() {
  return NextResponse.json(await readShopDesign(), { headers: { 'Cache-Control': 'no-store, max-age=0' } })
}

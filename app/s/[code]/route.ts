import { setTrafficEntry } from '@/lib/marketing/traffic-server'
import { NextRequest, NextResponse } from 'next/server'
import { CODE } from '@/lib/marketing/shared'
import { context, marketingDb, setContext } from '@/lib/marketing/server'
import { splitSpecsAndDescription } from '@/lib/supabaseClient'
export const dynamic = 'force-dynamic'
export async function GET(request: NextRequest, { params }: { params: { code: string } }) {
  const db = marketingDb()
  let videoId: string | null = null
  let destination = '/'
  if (db && CODE.test(params.code)) {
    const { data } = await db.from('marketing_videos').select('id,product_id').eq('code', params.code).eq('active', true).maybeSingle()
    if (data) {
      // Product selection only determines the landing page. Attribution is store-wide.
      videoId = data.id
      if (data.product_id) {
        const { data: product } = await db.from('products').select('id,specs').eq('id', data.product_id).maybeSingle()
        if (product && splitSpecsAndDescription(product.specs || '').isVisible) destination = '/product/' + product.id
      }
    }
  }
  const response = new NextResponse(null, { status: 302, headers: { Location: destination } })
  response.headers.set('Cache-Control', 'private, no-store')
  response.headers.set('Referrer-Policy', 'no-referrer')
  if (db) { setContext(response, context(request, videoId)); setTrafficEntry(response, request) }
  return response
}

import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabaseClient'
import { transaction } from '@/lib/server/db'
import { endpoint } from '@/lib/server/http'
import { uuid } from '@/lib/commerce/validation'

export const dynamic = 'force-dynamic'

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  if (process.env.COMMERCE_V2_ENABLED === 'true') return endpoint(async () => {
    const row = await transaction(async client => (await client.query<{ image_url: string | null }>('SELECT image_url FROM public.products WHERE id=$1', [uuid(params.id)])).rows[0], true)
    return imageResponse(row?.image_url ?? '')
  })
  const { data, error } = await supabase.from('products').select('image_url').eq('id', params.id).maybeSingle()
  const imageUrl = (data as { image_url?: string | null } | null)?.image_url ?? ''
  if (error || !imageUrl) return new NextResponse(null, { status: 404 })

  return imageResponse(imageUrl)
}

function imageResponse(imageUrl: string) {
  if (!imageUrl) return new NextResponse(null, { status: 404 })

  if (!imageUrl.startsWith('data:')) {
    return NextResponse.redirect(imageUrl, { status: 307, headers: { 'Cache-Control': 'public, max-age=0, must-revalidate' } })
  }

  const match = imageUrl.match(/^data:([^;]+);base64,([\s\S]+)$/)
  if (!match) return new NextResponse(null, { status: 404 })
  const bytes = Uint8Array.from(Buffer.from(match[2], 'base64'))
  return new NextResponse(bytes, {
    headers: {
      'Content-Type': match[1],
      'Cache-Control': 'public, max-age=0, must-revalidate',
    },
  })
}

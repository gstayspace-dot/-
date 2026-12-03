import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabaseClient'
import { searchProducts } from '@/lib/search-product-metadata'
import { decodeDataImage, fetchPublicImage, publicImageUrl, searchImageId } from '@/lib/search-image'

export const dynamic = 'force-dynamic'

const missing = () => new NextResponse(null, { status: 404, headers: { 'Cache-Control': 'public, max-age=300' } })

// Same-domain representative image of a public product (direct 200, no redirect).
export async function GET(_request: Request, { params }: { params: { file: string } }) {
  const id = searchImageId(params.file)
  if (!id) return missing()
  const products = await searchProducts()
  if (products === null) return new NextResponse(null, { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' } })
  if (!products.some(product => product.id === id && product.hasImage)) return missing()
  const { data, error } = await supabase.from('products').select('image_url').eq('id', id).maybeSingle()
  const source = (data as { image_url?: string | null } | null)?.image_url ?? ''
  if (error || !source) return missing()
  const image = source.startsWith('data:') ? decodeDataImage(source) : await fetchPublicImage(source).catch(() => null)
  if (!image) {
    // Some supplier hosts refuse server-side downloads: fall back to the previous behaviour (redirect to the original).
    if (!source.startsWith('data:') && publicImageUrl(source)) return NextResponse.redirect(source, { status: 307, headers: { 'Cache-Control': 'public, max-age=300' } })
    return new NextResponse(null, { status: 502, headers: { 'Cache-Control': 'no-store' } })
  }
  return new NextResponse(image.bytes, { headers: { 'Content-Type': image.type, 'Content-Length': String(image.bytes.length), 'Cache-Control': 'public, max-age=86400, s-maxage=86400', 'X-Content-Type-Options': 'nosniff' } })
}

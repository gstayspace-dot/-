import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabaseClient'
import { loadShippingSuppliers } from '@/lib/shipping-server'
import { DEFAULT_SHIPPING_NAME } from '@/lib/shipping-quote'
export const dynamic = 'force-dynamic'
export async function GET(_request: Request, { params }: { params: { id: string } }) {
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) return NextResponse.json({ error: '상품 ID를 확인해주세요.' }, { status: 400 })
  const { data, error } = await supabase.from('products').select('supplier_id').eq('id', params.id).maybeSingle()
  if (error || !data) return NextResponse.json({ error: '배송 정보를 불러오지 못했습니다.' }, { status: 404 })
  try {
    const [supplier] = await loadShippingSuppliers(data.supplier_id ? [data.supplier_id] : [])
    return NextResponse.json({ supplierId: supplier?.id ?? null, supplierName: supplier?.name ?? DEFAULT_SHIPPING_NAME, freeShippingThreshold: supplier?.free_shipping_threshold ?? 50000, shippingFee: supplier?.shipping_fee ?? 4000 }, { headers: { 'Cache-Control': 'no-store' } })
  } catch { return NextResponse.json({ error: '배송 정보를 불러오지 못했습니다.' }, { status: 503 }) }
}

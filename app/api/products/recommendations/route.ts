import { requireCommerce, transaction } from '@/lib/server/db'
import { endpoint } from '@/lib/server/http'
import { integer, uuid } from '@/lib/commerce/validation'
import { rowToProduct, toPublicProduct } from '@/lib/supabaseClient'
import type { CatalogProduct } from '@/lib/server/catalog'
export const dynamic = 'force-dynamic'
export async function GET(request: Request) {
  return endpoint(async () => {
    requireCommerce()
    const params = new URL(request.url).searchParams
    const supplierId = uuid(params.get('supplierId'))
    const remaining = integer(Number(params.get('remaining')), '부족 금액', 1)
    const excluded = (params.get('exclude') ?? '').split(',').filter(Boolean).slice(0, 100).map(uuid)
    return transaction(async client => {
      const rows = (await client.query<CatalogProduct & { recommendation_price: number; requires_options: boolean }>(`SELECT p.*, (p.live_price+COALESCE(o.extra,0)) AS recommendation_price, o.total>0 AS requires_options
        FROM public.products p JOIN public.suppliers s ON s.id=p.supplier_id AND s.is_active=true
        LEFT JOIN LATERAL (SELECT count(*) AS total, min(additional_price) FILTER(WHERE stock>0 AND is_active=true) AS extra FROM public.product_options WHERE product_id=p.id) o ON true
        WHERE p.supplier_id=$1 AND NOT(p.id=ANY($2::uuid[])) AND ((o.total=0 AND p.quantity>0) OR (o.total>0 AND o.extra IS NOT NULL))
        ORDER BY CASE WHEN p.live_price+COALESCE(o.extra,0) BETWEEN $3 AND $3+20000 THEN 0 ELSE 1 END, abs(p.live_price+COALESCE(o.extra,0)-$3),p.id LIMIT 200`, [supplierId, excluded, remaining])).rows
      return { products: rows.filter(row => rowToProduct(row).isVisible).slice(0, 3).map(row => ({ ...toPublicProduct(rowToProduct(row)), supplierId, recommendationPrice: row.recommendation_price, requiresOptions: row.requires_options })) }
    }, true)
  })
}

import { requireCommerce, transaction } from '@/lib/server/db'
import { endpoint } from '@/lib/server/http'
import { loadOrder, authorizeOrder, customerOrder, storedQuote } from '@/lib/server/orders'
export const dynamic = 'force-dynamic'
export async function GET(request: Request, { params }: { params: { id: string } }) {
  return endpoint(async () => {
    requireCommerce()
    return transaction(async client => { const order = await loadOrder(client, params.id); authorizeOrder(order, request); const safe = customerOrder(order); return { order: safe, quote: await storedQuote(client, order) } }, true)
  })
}

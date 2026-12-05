import { requireCommerce } from '@/lib/server/db'
import { endpoint } from '@/lib/server/http'
import { sameOrigin } from '@/lib/server/auth'
import { cancelCustomerOrder } from '@/lib/server/orders'
export async function POST(request: Request, { params }: { params: { id: string } }) {
  return endpoint(async () => { requireCommerce(); sameOrigin(request); return cancelCustomerOrder(params.id, request) })
}

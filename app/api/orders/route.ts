import { requireCommerce } from '@/lib/server/db'
import { endpoint, body } from '@/lib/server/http'
import { sameOrigin } from '@/lib/server/auth'
import { createOrder } from '@/lib/server/orders'
export async function POST(request: Request) {
  return endpoint(async () => { requireCommerce(); sameOrigin(request); return createOrder(await body(request), request.headers.get('Idempotency-Key')) }, 201)
}

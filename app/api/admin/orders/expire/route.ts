import { requireCommerce } from '@/lib/server/db'
import { endpoint } from '@/lib/server/http'
import { requireAdmin } from '@/lib/server/auth'
import { expireOrders } from '@/lib/server/orders'
export async function POST(request: Request) {
  return endpoint(async () => { await requireAdmin(request); requireCommerce(); return expireOrders() })
}

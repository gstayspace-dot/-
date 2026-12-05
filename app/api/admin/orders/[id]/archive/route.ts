import { requireCommerce } from '@/lib/server/db'
import { endpoint, body } from '@/lib/server/http'
import { requireAdmin } from '@/lib/server/auth'
import { archiveAdminOrder } from '@/lib/server/admin-orders'
export async function POST(request: Request, { params }: { params: { id: string } }) {
  return endpoint(async () => { const actor = await requireAdmin(request); requireCommerce(); return archiveAdminOrder(params.id, await body(request), actor.username) })
}

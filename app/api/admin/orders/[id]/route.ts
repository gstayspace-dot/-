import { requireCommerce } from '@/lib/server/db'
import { endpoint, body } from '@/lib/server/http'
import { requireAdmin } from '@/lib/server/auth'
import { adminOrderDetail, saveAdminOrder } from '@/lib/server/admin-orders'
export const dynamic = 'force-dynamic'
export async function GET(request: Request, { params }: { params: { id: string } }) {
  return endpoint(async () => {
    await requireAdmin(request); requireCommerce()
    return adminOrderDetail(params.id)
  })
}
export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  return endpoint(async () => { const actor = await requireAdmin(request); requireCommerce(); return saveAdminOrder(params.id, await body(request), actor.username) })
}

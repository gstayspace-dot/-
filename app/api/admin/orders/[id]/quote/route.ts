import { requireCommerce } from '@/lib/server/db'
import { endpoint, body } from '@/lib/server/http'
import { requireAdmin } from '@/lib/server/auth'
import { previewAdminOrder } from '@/lib/server/admin-orders'
export async function POST(request: Request, { params }: { params: { id: string } }) {
  return endpoint(async () => { await requireAdmin(request); requireCommerce(); return previewAdminOrder(params.id, await body(request)) })
}

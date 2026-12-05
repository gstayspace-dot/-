import { requireAdmin } from '@/lib/server/auth'
import { endpoint } from '@/lib/server/http'
export const dynamic = 'force-dynamic'
export async function GET(request: Request) {
  return endpoint(async () => { const session = await requireAdmin(request); return { role: session.role, username: session.username } })
}

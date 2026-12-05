import { database, requireCommerce } from '@/lib/server/db'
import { endpoint } from '@/lib/server/http'
export const dynamic = 'force-dynamic'
export async function GET() {
  return endpoint(async () => { requireCommerce(); return { suppliers: (await database().query('SELECT * FROM public.suppliers WHERE is_active=true ORDER BY code')).rows } })
}

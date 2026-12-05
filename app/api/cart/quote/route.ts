import { requireCommerce, transaction } from '@/lib/server/db'
import { endpoint, body } from '@/lib/server/http'
import { selections } from '@/lib/commerce/validation'
import { quote } from '@/lib/server/quote'
export const dynamic = 'force-dynamic'
export async function POST(request: Request) {
  return endpoint(async () => { requireCommerce(); const input = await body(request); return transaction(client => quote(client, selections(input.items)), true) })
}

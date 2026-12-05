import { database } from '@/lib/server/db'
import { endpoint } from '@/lib/server/http'
export const dynamic = 'force-dynamic'
export async function GET() {
  return endpoint(async () => {
    const enabled = process.env.COMMERCE_V2_ENABLED === 'true'
    if (!enabled) return { enabled: false, checkoutEnabled: false, tossEnabled: false }
    const active = (await database().query('SELECT active FROM public.commerce_runtime_config WHERE singleton=true')).rows[0]?.active === true
    const clientKey = process.env.NEXT_PUBLIC_TOSS_CLIENT_KEY?.trim() ?? ''
    const variantKey = process.env.TOSS_COMMERCE_VARIANT_KEY?.trim() ?? ''
    return { enabled, checkoutEnabled: active, tossEnabled: process.env.NEXT_PUBLIC_ENABLE_TOSS_PAYMENTS === 'true' && !!clientKey && !!variantKey, clientKey, variantKey }
  })
}

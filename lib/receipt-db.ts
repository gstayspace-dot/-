import { createClient, type SupabaseClient } from '@supabase/supabase-js'
let client: SupabaseClient | null = null
export function receiptDb() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!key) return null
  if (!client) client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://iuqettindwhdhrxdfpip.supabase.co', key, { auth: { persistSession: false, autoRefreshToken: false } })
  return client
}

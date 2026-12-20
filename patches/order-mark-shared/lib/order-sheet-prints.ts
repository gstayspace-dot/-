import 'server-only'
import { createClient } from '@supabase/supabase-js'

// 발주서 출력완료 records shared by every admin device.
// Table (created by the DB admin):
//   create table if not exists public.order_sheet_prints (order_id text primary key, printed_at timestamptz not null default now());
//   alter table public.order_sheet_prints enable row level security;   -- no policies: only the server key can read/write
export const ORDER_PRINT_KEEP_DAYS = 120

export function orderPrintsDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(4000) }) } })
}

// The table does not exist yet (before the DB admin runs the SQL above).
export function missingTable(error: { code?: string; message?: string } | null) {
  return !!error && (error.code === '42P01' || error.code === 'PGRST205' || /order_sheet_prints/.test(error.message ?? ''))
}

export const isOrderId = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-zA-Z-]{8,64}$/.test(value)

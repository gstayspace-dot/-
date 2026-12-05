import 'server-only'
import { Pool, type PoolClient } from 'pg'
import { CommerceError } from '../commerce/errors'

const globalDb = globalThis as typeof globalThis & { commercePool?: Pool }
export function database(): Pool {
  if (!process.env.SUPABASE_DB_URL) throw new CommerceError('DATABASE_NOT_CONFIGURED', '서버 DB 연결 설정이 필요합니다.', 503)
  return globalDb.commercePool ??= new Pool({ connectionString: process.env.SUPABASE_DB_URL, max: 5, connectionTimeoutMillis: 8000, idleTimeoutMillis: 30000, ssl: process.env.COMMERCE_DB_SSL === 'disable' ? false : { rejectUnauthorized: true, ...(process.env.COMMERCE_DB_CA ? { ca: process.env.COMMERCE_DB_CA.replace(/\\n/g, '\n') } : {}) } })
}
export function requireCommerce() {
  if (process.env.COMMERCE_V2_ENABLED !== 'true') throw new CommerceError('COMMERCE_DISABLED', '새 주문 시스템은 아직 활성화되지 않았습니다.', 503)
}
export async function transaction<T>(fn: (client: PoolClient) => Promise<T>, readOnly = false): Promise<T> {
  const client = await database().connect()
  try {
    await client.query(readOnly ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN')
    await client.query("SET LOCAL statement_timeout = '15s'")
    if (!readOnly) await client.query("SELECT set_config('app.commerce_writer', 'true', true)")
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (error) { await client.query('ROLLBACK'); throw error }
  finally { client.release() }
}

// Web Crypto only: shared by Edge middleware and Node route handlers.
export type AdminSession = { username: string; role: 'super' | 'sub'; exp: number }
const encoder = new TextEncoder()
function encode(bytes: Uint8Array) { return btoa(String.fromCharCode(...Array.from(bytes))).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_') }
function decode(value: string) { return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)) }
async function key() {
  const secret = process.env.ADMIN_SESSION_SECRET
  if (!secret || secret.length < 32) throw new Error('ADMIN_SESSION_SECRET must contain at least 32 characters')
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
}
export async function issueAdminSession(username: string, role: AdminSession['role']) {
  const data = encode(encoder.encode(JSON.stringify({ username, role, exp: Math.floor(Date.now() / 1000) + 8 * 3600 })))
  return `${data}.${encode(new Uint8Array(await crypto.subtle.sign('HMAC', await key(), encoder.encode(data))))}`
}
export async function verifyAdminSession(token?: string): Promise<AdminSession | null> {
  try {
    if (!token || token.length > 4096) return null
    const [data, signature, extra] = token.split('.')
    if (!data || !signature || extra || !await crypto.subtle.verify('HMAC', await key(), decode(signature), encoder.encode(data))) return null
    const session = JSON.parse(new TextDecoder().decode(decode(data))) as AdminSession
    if (!Number.isInteger(session.exp) || session.exp <= Math.floor(Date.now() / 1000) || !session.username || !['super', 'sub'].includes(session.role)) return null
    return session
  } catch { return null }
}

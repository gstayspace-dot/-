import 'server-only'
import { CommerceError } from './commerce/errors'
import { designMode, type DesignMode } from './shop-design'

const MAX_BODY_BYTES = 2048
export const SETTINGS_HEADERS = {
  'Cache-Control': 'no-store, max-age=0',
  'X-Content-Type-Options': 'nosniff',
}

// Use the configured public origin behind the load balancer, not a supplied Host.
export async function designChange(request: Request): Promise<{ mode: DesignMode; revision: number }> {
  const origin = request.headers.get('origin')
  const allowed = [new URL(process.env.NEXT_PUBLIC_APP_URL || request.url).origin]
  for (const value of (process.env.ADMIN_ALLOWED_ORIGINS || '').split(',').filter(value => value.trim())) {
    allowed.push(new URL(value.trim()).origin)
  }
  if (!origin || !allowed.includes(origin) || request.headers.get('sec-fetch-site') === 'cross-site' || request.headers.get('x-living-settings') !== '1') {
    throw new CommerceError('CROSS_ORIGIN', '관리자 설정 화면에서 다시 시도해주세요.', 403)
  }
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new CommerceError('INVALID_CONTENT_TYPE', 'JSON 요청만 허용됩니다.', 415)
  }
  const length = request.headers.get('content-length')
  if (length && (!/^\d+$/.test(length) || Number(length) > MAX_BODY_BYTES)) {
    throw new CommerceError('BODY_TOO_LARGE', '설정 요청이 너무 큽니다.', 413)
  }
  const reader = request.body?.getReader()
  const chunks: Uint8Array[] = []
  let bytes = 0
  if (reader) {
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        bytes += value.byteLength
        if (bytes > MAX_BODY_BYTES) {
          await reader.cancel()
          throw new CommerceError('BODY_TOO_LARGE', '설정 요청이 너무 큽니다.', 413)
        }
        chunks.push(value)
      }
    } finally { reader.releaseLock() }
  }
  const buffer = new Uint8Array(bytes)
  let offset = 0
  for (const chunk of chunks) { buffer.set(chunk, offset); offset += chunk.byteLength }
  let data: unknown
  try { data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer)) }
  catch { throw new CommerceError('INVALID_JSON', 'JSON 형식을 확인해주세요.') }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new CommerceError('INVALID_SETTINGS', '설정 형식을 확인해주세요.')
  const input = data as Record<string, unknown>
  if (Object.keys(input).some(key => key !== 'mode' && key !== 'revision') || !designMode(input.mode) || !Number.isSafeInteger(input.revision) || (input.revision as number) < 0 || (input.revision as number) > 2147483645) {
    throw new CommerceError('INVALID_SETTINGS', '디자인 모드와 버전을 확인해주세요.')
  }
  return { mode: input.mode, revision: input.revision as number }
}

import 'server-only'
import { NextResponse } from 'next/server'
import { CommerceError } from '../commerce/errors'
import { object } from '../commerce/validation'

export async function body(request: Request, maxLength = 200_000) {
  const raw = await request.text()
  if (raw.length > maxLength) throw new CommerceError('BODY_TOO_LARGE', '요청이 너무 큽니다.', 413)
  try { return object(JSON.parse(raw)) } catch (error) {
    if (error instanceof CommerceError) throw error
    throw new CommerceError('INVALID_JSON', 'JSON 형식을 확인해 주세요.')
  }
}
export async function endpoint(fn: () => Promise<unknown>, status = 200) {
  try {
    const result = await fn()
    return result instanceof NextResponse ? result : NextResponse.json(result, { status, headers: { 'Cache-Control': 'no-store' } })
  }
  catch (error) {
    if (error instanceof CommerceError) return NextResponse.json({ error: error.message, code: error.code }, { status: error.status })
    const code = (error as { code?: string }).code
    console.error('commerce request failed', { code: code ?? 'UNKNOWN' })
    if (code === '23505' || code === '40001' || code === '40P01') return NextResponse.json({ error: '동시 변경이 발생했습니다. 다시 시도해 주세요.', code: 'CONCURRENT_UPDATE' }, { status: 409 })
    return NextResponse.json({ error: '서버 처리에 실패했습니다.', code: 'SERVER_ERROR' }, { status: 500 })
  }
}

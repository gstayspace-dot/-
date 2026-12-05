import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'node:crypto'
import { receiptAdmin } from '@/lib/receipt-admin-auth'
import { sameOrigin } from '@/lib/marketing/server'
import { dispatchMarketing } from '@/lib/marketing/delivery'
export async function POST(request: NextRequest) {
  const secret = process.env.MARKETING_DISPATCH_SECRET || ''
  const supplied = request.headers.get('authorization') || ''
  const expected = 'Bearer ' + secret
  const job = secret.length >= 32 && supplied.length === expected.length && timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))
  if (!job && !((await receiptAdmin(request)) && sameOrigin(request))) return NextResponse.json({ error: '권한이 없습니다.' }, { status: 401 })
  try { return NextResponse.json(await dispatchMarketing(), { headers: { 'Cache-Control': 'no-store' } }) }
  catch { return NextResponse.json({ error: '전송 상태를 확인해주세요.' }, { status: 503 }) }
}

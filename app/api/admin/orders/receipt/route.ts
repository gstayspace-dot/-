import { receiptAdmin } from '@/lib/receipt-admin-auth'
import { NextResponse, type NextRequest } from 'next/server'
import { issueReceipt } from '@/lib/cash-receipt'
export async function POST(request: NextRequest) {
  if (!(await receiptAdmin(request))) return NextResponse.json({ error: '관리자로 다시 로그인한 후 진행해주세요.' }, { status: 401 })
  let body
  try { body = await request.json() } catch { return NextResponse.json({ error: '잘못된 요청입니다.' }, { status: 400 }) }
  if (!body || typeof body.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.id)) return NextResponse.json({ error: '주문을 확인해주세요.' }, { status: 400 })
  try { return NextResponse.json({ receipt: await issueReceipt(body.id) }) } catch { return NextResponse.json({ error: '발급 처리 결과를 확인해야 합니다. 페이앱 판매자 사이트에서 확인해주세요.' }, { status: 502 }) }
}

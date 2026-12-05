import { NextRequest } from 'next/server'
import { receiptAdmin } from './receipt-admin-auth'
import { receiptDb } from './receipt-db'

export async function validateSupplierSelection(request: Request, body: Record<string, unknown>): Promise<string | null> {
  if (!Object.prototype.hasOwnProperty.call(body, 'supplierId')) return null
  if (!(await receiptAdmin(new NextRequest(request.url, { method: request.method, headers: request.headers })))) return '배송처를 지정하려면 관리자로 다시 로그인해주세요.'
  if (body.supplierId === '' || body.supplierId === null) return null
  if (typeof body.supplierId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.supplierId)) return '배송처를 확인해주세요.'
  const db = receiptDb()
  if (!db) return '배송처 설정을 불러올 수 없습니다.'
  const { data, error } = await db.from('suppliers').select('id').eq('id', body.supplierId).maybeSingle()
  return error || !data ? '등록된 배송처를 선택해주세요.' : null
}

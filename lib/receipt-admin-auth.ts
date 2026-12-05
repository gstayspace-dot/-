import { requireAdmin } from './server/auth'
import type { NextRequest } from 'next/server'
// All legacy receipt, marketing and live APIs use the current signed session.
export async function receiptAdmin(request: NextRequest) {
  try { await requireAdmin(request); return true } catch { return false }
}

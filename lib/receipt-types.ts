export type ReceiptSummary = {
  requested: boolean
  purpose: 'income' | 'expense' | null
  identifier_masked: string | null
  status: string
  approval_number: string | null
  amount: number | null
  issued_at: string | null
  receipt_url: string | null
  error_code: string | null
}
export const RECEIPT_STATUS: Record<string, string> = {
  not_requested: '미신청', awaiting_payment: '신청 · 결제 대기', issuing: '발급 처리 중', issued: '발급 완료', failed: '발급 실패', uncertain: '발급 결과 확인 필요', not_eligible: '발급 대상 아님', manual_review: '관리자 확인 필요', cancel_pending: '취소 처리 중', cancelled: '취소 완료', cancel_uncertain: '취소 결과 확인 필요',
}

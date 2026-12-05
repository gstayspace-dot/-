import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { receiptDb } from './receipt-db'
import { payappConfig, trustedPayurl } from './payapp'
import type { ReceiptSummary } from './receipt-types'
export type ReceiptChoice = { requested: boolean; purpose?: 'income' | 'expense'; identifier?: string }
const SUMMARY = 'requested,purpose,identifier_masked,status,approval_number,amount,issued_at,receipt_url,error_code'
export function parseReceiptChoice(input: unknown): ReceiptChoice {
  if (input === undefined) return { requested: false }
  if (!input || typeof input !== 'object') throw new Error('현금영수증 신청 정보를 확인해주세요.')
  const value = input as Record<string, unknown>
  if (typeof value.requested !== 'boolean') throw new Error('현금영수증 신청 여부를 선택해주세요.')
  if (!value.requested) return { requested: false }
  const identifier = typeof value.identifier === 'string' ? value.identifier.replace(/[-\s]/g, '') : ''
  if (value.purpose === 'income' && /^010\d{8}$/.test(identifier)) return { requested: true, purpose: 'income', identifier }
  if (value.purpose === 'expense' && /^\d{10}$/.test(identifier)) {
    const weights = [1,3,7,1,3,7,1,3,5]
    const digits = Array.from(identifier, Number)
    const sum = weights.reduce((value, weight, index) => value + weight * digits[index], 0) + Math.floor(digits[8] * 5 / 10)
    if ((10 - sum % 10) % 10 === digits[9]) return { requested: true, purpose: 'expense', identifier }
  }
  throw new Error(value.purpose === 'expense' ? '올바른 사업자등록번호 10자리를 입력해주세요.' : '소득공제용 휴대폰번호 11자리를 입력해주세요.')
}
function encryptionKey() {
  const value = payappConfig().linkval
  if (!value) throw new Error('Receipt encryption is not configured')
  return createHash('sha256').update(`living-receipt-v1:${value}`).digest()
}
export function encryptReceiptIdentifier(value: string, orderId: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv)
  cipher.setAAD(Buffer.from(orderId))
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), ciphertext].map(value => value.toString('base64')).join('.')
}
export function decryptReceiptIdentifier(value: string, orderId: string) {
  const [iv, tag, data] = value.split('.').map(value => Buffer.from(value, 'base64'))
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), iv)
  decipher.setAAD(Buffer.from(orderId)); decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
}
export async function receiptsReady() {
  const db = receiptDb()
  if (!db || !payappConfig().linkval) return false
  const { error } = await db.from('order_cash_receipts').select('order_id').limit(0)
  return !error
}
export async function saveReceiptChoice(orderId: string, choice: ReceiptChoice) {
  if (!choice.requested) return
  const db = receiptDb()
  if (!db) throw new Error('현금영수증 설정이 준비 중입니다.')
  const identifier = choice.identifier!
  const { error } = await db.from('order_cash_receipts').insert({ order_id: orderId, requested: true, purpose: choice.purpose, identifier_encrypted: encryptReceiptIdentifier(identifier, orderId), identifier_masked: `${identifier.slice(0,3)}${'*'.repeat(identifier.length - 5)}${identifier.slice(-2)}`, status: 'awaiting_payment' })
  if (error) throw new Error('현금영수증 신청 정보를 저장하지 못했습니다.')
}
export async function receiptSummary(orderId: string): Promise<ReceiptSummary | null> {
  const db = receiptDb(); if (!db) return null
  const { data, error } = await db.from('order_cash_receipts').select(SUMMARY).eq('order_id', orderId).maybeSingle()
  if (error && ['42P01','PGRST205'].includes(error.code)) return null
  if (error) throw new Error('Receipt lookup failed')
  return data as ReceiptSummary | null
}
export async function receiptSummaries(ids: string[]) {
  const db = receiptDb()
  const result = new Map<string, ReceiptSummary>()
  if (!db) return result
  if (!ids.length) return result
  // Receipts exist only for orders that asked for one, so reading the whole table in a few pages
  // replaces one sequential lookup per 50 orders (the main cause of a slow admin order list).
  const wanted = new Set(ids)
  for (let start = 0; ; start += 1000) {
    const { data, error } = await db.from('order_cash_receipts').select(`order_id,${SUMMARY}`).order('order_id', { ascending: true }).range(start, start + 999)
    if (error) throw new Error('Receipt lookup failed')
    for (const row of data ?? []) if (wanted.has(row.order_id)) result.set(row.order_id, row as ReceiptSummary)
    if ((data ?? []).length < 1000) break
  }
  return result
}
export async function payappApi(parameters: Record<string, string>) {
  const config = payappConfig()
  const response = await fetch('https://api.payapp.kr/oapi/apiLoad.html', { method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(20000), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ userid: config.userid, linkkey: config.linkkey, ...parameters }) })
  if (!response.ok) throw new Error('PayApp response uncertain')
  return new URLSearchParams(await response.text())
}
export function koreaTransactionTime(value: string) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime()) || date.getTime() > Date.now() + 60000 || Date.now() - date.getTime() > 6 * 86400000) throw new Error('Receipt transaction date invalid')
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(date).replace(/\D/g, '')
}
export type CashDetails = { amount: number; supply: number; vat: number; taxType: 'TG01' | 'TG02' }
export function taxableCash(amount: number): CashDetails {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('Invalid cash amount')
  const vat = Math.floor(amount / 11)
  return { amount, supply: amount - vat, vat, taxType: 'TG01' }
}
export async function callbackCash(get: (key: string) => string, total: number): Promise<CashDetails | null | 'review'> {
  const type = get('pay_type')
  if (type === '16') {
    const result = await payappApi({ cmd: 'getNaverpayCashPrice', mul_no: get('mul_no') })
    if (result.get('state') !== '1') return 'review'
    const amount = Number(result.get('totalCashAmount')), supply = Number(result.get('supplyCashAmount')), vat = Number(result.get('vatCashAmount'))
    if (amount === 0) return null
    if (![amount,supply,vat].every(Number.isSafeInteger) || amount <= 0 || amount > total || supply < 0 || vat < 0 || supply + vat !== amount) return 'review'
    return { amount, supply, vat, taxType: vat === 0 ? 'TG02' : 'TG01' }
  }
  const mixedField = type === '25' ? 'tosspay_cashamt' : type === '21' ? 'smilepay_smilecash' : ''
  if (mixedField) {
    if (!/^\d+$/.test(get(mixedField))) return 'review'
    const amount = Number(get(mixedField))
    if (!amount) return null
    if (amount > total) return 'review'
    return taxableCash(amount)
  }
  if (!['6','7','24'].includes(type)) return type === '15' ? 'review' : null
  if (type === '24') {
    const tax = Number(get('myaccount_taxvatprice')), free = Number(get('myaccount_taxfreeprice'))
    if (![tax,free].every(Number.isSafeInteger) || tax < 0 || free < 0 || tax + free > total || (tax > 0 && free > 0) || tax + free <= 0) return 'review'
    return free > 0 ? { amount: free, supply: free, vat: 0, taxType: 'TG02' } : taxableCash(tax)
  }
  if (Number(get('amount_taxfree')) > 0) {
    if (Number(get('amount_taxfree')) !== total) return 'review'
    return { amount: total, supply: total, vat: 0, taxType: 'TG02' }
  }
  return taxableCash(total)
}
export async function issueReceipt(orderId: string, cash?: CashDetails | null | 'review', paymentType?: string) {
  const db = receiptDb(); if (!db) return null
  const { data: row, error } = await db.from('order_cash_receipts').select('*').eq('order_id', orderId).maybeSingle()
  if (error) throw new Error('Receipt lookup failed')
  if (!row?.requested) return null
  if (row.cashstno || row.error_code === '20021' || ['PARTIAL_REFUND_REVIEW','CANCEL_DURING_ISSUE'].includes(row.error_code)) return receiptSummary(orderId)
  if (['issued','issuing','uncertain','cancel_pending','cancelled','cancel_uncertain'].includes(row.status)) return receiptSummary(orderId)
  const { data: order, error: orderError } = await db.from('orders').select('*').eq('id', orderId).maybeSingle()
  if (orderError || !order) throw new Error('Receipt order lookup failed')
  if (!order.payment_confirmed_at || !['결제완료','배송중','배송완료'].includes(order.status)) return receiptSummary(orderId)
  const details = cash === undefined ? (row.amount ? { amount: row.amount, supply: row.supply_amount, vat: row.vat_amount, taxType: row.tax_type } : order.payment_method === 'BANK' ? taxableCash(order.total_price) : 'review') : cash
  if (details === null || details === 'review') {
    const { error } = await db.from('order_cash_receipts').update({ status: details === null ? 'not_eligible' : 'manual_review', payment_type: paymentType, updated_at: new Date().toISOString() }).eq('order_id', orderId).in('status',['awaiting_payment','failed','manual_review','not_eligible'])
    if (error) throw new Error('Receipt state save failed')
    return receiptSummary(orderId)
  }
  const { data: claimed, error: claimError } = await db.from('order_cash_receipts').update({ status: 'issuing', amount: details.amount, supply_amount: details.supply, vat_amount: details.vat, tax_type: details.taxType, paid_at: order.payment_confirmed_at, payment_type: paymentType || row.payment_type || order.payment_method, updated_at: new Date().toISOString() }).eq('order_id', orderId).in('status',['awaiting_payment','failed','manual_review','not_eligible']).select('order_id')
  if (claimError) throw new Error('Receipt claim failed')
  if (!claimed?.length) return receiptSummary(orderId)
  const { data: latestOrder, error: latestError } = await db.from('orders').select('status').eq('id',orderId).maybeSingle()
  if (latestError || !latestOrder) throw new Error('Receipt payment recheck failed')
  if (!['결제완료','배송중','배송완료'].includes(latestOrder.status)) {
    await db.from('order_cash_receipts').update({ status: 'cancelled' }).eq('order_id',orderId).eq('status','issuing')
    return receiptSummary(orderId)
  }
  let result: Record<string, unknown>
  try {
    const identifier = decryptReceiptIdentifier(row.identifier_encrypted, orderId)
    const data = await payappApi({ cmd: 'cashStRegist', good_name: '리빙라방 주문 상품', buyr_name: order.customer_name, buyr_tel1: order.customer_phone.replace(/\D/g,''), id_info: identifier, trad_time: koreaTransactionTime(order.payment_confirmed_at), tr_code: row.purpose === 'expense' ? '1' : '0', amt_tot: String(details.amount), amt_sup: String(details.supply), amt_svc: '0', amt_tax: String(details.vat), corp_tax_type: details.taxType, ...(order.payment_key?.startsWith('payapp:') ? { mul_no: order.payment_key.slice(7) } : {}) })
    if (data.get('state') !== '1') result = { status: data.get('errno') === '20021' ? 'manual_review' : 'failed', error_code: data.get('errno')?.slice(0,30) || 'PROVIDER_REJECTED' }
    else if (!data.get('cashstno') || !data.get('receipt_no')) result = { status: 'uncertain', error_code: 'INCOMPLETE_RESPONSE' }
    else {
      let url: string | null = null
      try { if (data.get('cashsturl')) url = trustedPayurl(data.get('cashsturl')!) } catch { /* No untrusted invoice link. */ }
      result = { status: 'issued', cashstno: data.get('cashstno'), approval_number: data.get('receipt_no'), receipt_url: url, issued_at: new Date().toISOString(), error_code: null }
    }
  } catch { result = { status: 'uncertain', error_code: 'RESULT_UNCONFIRMED' } }
  const { data: saved, error: saveError } = await db.from('order_cash_receipts').update({ ...result, updated_at: new Date().toISOString() }).eq('order_id',orderId).eq('status','issuing').select('order_id')
  if (saveError) throw new Error('Receipt result save failed; do not reissue')
  if (!saved?.length) {
    const { data: concurrent, error: concurrentError } = await db.from('order_cash_receipts').select('*').eq('order_id',orderId).maybeSingle()
    if (concurrentError || !concurrent || !['PARTIAL_REFUND_REVIEW','CANCEL_DURING_ISSUE'].includes(concurrent.error_code)) throw new Error('Receipt concurrent result requires review')
    const { error: reviewError } = await db.from('order_cash_receipts').update({ ...result, status: 'manual_review', error_code: concurrent.error_code, updated_at: new Date().toISOString() }).eq('order_id',orderId).eq('status',concurrent.status)
    if (reviewError) throw new Error('Receipt cancellation result requires review')
    if (concurrent.error_code === 'CANCEL_DURING_ISSUE' && result.status === 'issued') await cancelReceipt(orderId)
  }
  return receiptSummary(orderId)
}
export async function cancelReceipt(orderId: string, partial = false) {
  const db = receiptDb(); if (!db) return
  const { data: row, error } = await db.from('order_cash_receipts').select('*').eq('order_id',orderId).maybeSingle()
  if (error) throw new Error('Receipt lookup failed')
  if (!row?.requested || row.status === 'cancelled') return
  if (row.error_code === 'PARTIAL_REFUND_REVIEW' || (row.error_code === 'CANCEL_DURING_ISSUE' && !row.cashstno)) return
  if (partial || row.error_code === '20021' || ['issuing','uncertain','cancel_pending','cancel_uncertain'].includes(row.status)) {
    const { error } = await db.from('order_cash_receipts').update({ status: 'manual_review', error_code: partial ? 'PARTIAL_REFUND_REVIEW' : 'CANCEL_DURING_ISSUE' }).eq('order_id',orderId).eq('status',row.status)
    if (error) throw new Error('Receipt cancellation save failed')
    return
  }
  if (!row.cashstno) {
    const { error } = await db.from('order_cash_receipts').update({ status: 'cancelled' }).eq('order_id',orderId).eq('status',row.status)
    if (error) throw new Error('Receipt cancellation save failed')
    return
  }
  const { data: claimed, error: claimError } = await db.from('order_cash_receipts').update({ status: 'cancel_pending' }).eq('order_id',orderId).eq('status',row.status).select('order_id')
  if (claimError) throw new Error('Receipt cancellation claim failed')
  if (!claimed?.length) return
  let status = 'cancel_uncertain'
  try { const data = await payappApi({ cmd: 'cashStCancel', cashstno: row.cashstno }); status = data.get('state') === '1' ? 'cancelled' : 'manual_review' } catch { /* Do not retry an ambiguous cancellation. */ }
  const { error: saveError } = await db.from('order_cash_receipts').update({ status, updated_at: new Date().toISOString() }).eq('order_id',orderId).eq('status','cancel_pending')
  if (saveError) throw new Error('Receipt cancellation result save failed')
}

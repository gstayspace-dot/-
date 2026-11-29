import 'server-only'
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { payappConfig, trustedPayurl } from './payapp'
import { supabase } from './supabaseClient'
import { payappFinancialLocked } from './payapp-order'

type LinkOrder = { id: string; total_price: number; status: string; payment_key?: string | null; payment_method?: string | null; payment_amount?: number | null; payment_confirmed_at?: string | null; payapp_link_encrypted?: string | null; customer_request?: string | null }
function key() {
  const secret = payappConfig().linkval
  if (!secret) throw new Error('페이앱 결제 설정을 확인해주세요.')
  return createHash('sha256').update('living-payapp-link-v1:' + secret).digest()
}
function context(order: LinkOrder) {
  if (!/^payapp:\d+$/.test(order.payment_key ?? '') || !Number.isSafeInteger(order.payment_amount) || Number(order.payment_amount) <= 0) throw new Error('기존 페이앱 결제 요청을 확인해주세요.')
  return Buffer.from(`${order.id}:${order.payment_key}:${order.payment_amount}`)
}
export function encryptPayappLink(order: LinkOrder, raw: string) {
  if (raw.length > 2000) throw new Error('결제 링크가 너무 깁니다.')
  const url = trustedPayurl(raw)
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key(), iv)
  cipher.setAAD(context(order))
  const encrypted = Buffer.concat([cipher.update(url, 'utf8'), cipher.final()])
  return ['v1',iv.toString('base64'),cipher.getAuthTag().toString('base64'),encrypted.toString('base64')].join('.')
}
export function decryptPayappLink(order: LinkOrder) {
  const parts = (order.payapp_link_encrypted ?? '').split('.')
  if (parts.length !== 4 || parts[0] !== 'v1') throw new Error('저장된 결제 링크를 확인할 수 없습니다.')
  const decipher = createDecipheriv('aes-256-gcm',key(),Buffer.from(parts[1],'base64'))
  decipher.setAAD(context(order));decipher.setAuthTag(Buffer.from(parts[2],'base64'))
  return trustedPayurl(Buffer.concat([decipher.update(Buffer.from(parts[3],'base64')),decipher.final()]).toString('utf8'))
}
export async function payappLinkStorageReady() {
  const { error } = await supabase.from('orders').select('payapp_link_encrypted').limit(0)
  return !error
}
export function needsPayappResendLink(order: LinkOrder) {
  return payappFinancialLocked(order) && order.status === '결제대기' && !order.payment_confirmed_at
}
export function payappLinkForResend(order: LinkOrder) {
  if (!needsPayappResendLink(order)) return undefined
  if (order.payment_amount !== order.total_price) throw new Error('주문 금액과 기존 결제 요청 금액이 다릅니다. 페이앱에서 거래를 먼저 확인해주세요. 문자를 발송하지 않았습니다.')
  if (!order.payapp_link_encrypted) throw new Error('이전 주문의 결제 링크가 저장되어 있지 않습니다. 페이앱 판매자 화면이나 기존 문자에서 이 주문의 결제 링크를 복사해 입력해주세요. 새 결제 요청은 생성하지 않습니다.')
  return decryptPayappLink(order)
}

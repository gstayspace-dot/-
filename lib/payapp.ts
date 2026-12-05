import { createHmac, timingSafeEqual } from 'node:crypto'

export const PAYAPP_ORIGIN = 'https://xn--oi2bm5bw2c73c.com'
const CHECKOUT_ORIGINS = new Set([PAYAPP_ORIGIN, 'https://yeongjinsangsa-865821327055.asia-northeast3.run.app'])
export function allowedPayappOrigin(origin: string | null, requestUrl: string) {
  if (!origin || origin === 'null') return false
  if (CHECKOUT_ORIGINS.has(origin)) return true
  return process.env.NODE_ENV !== 'production' && origin === new URL(requestUrl).origin
}
export function payappConfig() {
  const userid = process.env.PAYAPP_USER_ID?.trim() ?? ''
  const linkkey = process.env.PAYAPP_LINK_KEY?.trim() ?? ''
  const linkval = process.env.PAYAPP_LINK_VALUE?.trim() ?? ''
  return { userid, linkkey, linkval, enabled: process.env.PAYAPP_ENABLED === 'true' && Boolean(userid && linkkey && linkval) }
}
export function secureEqual(a: string, b: string) {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}
export function payappToken(purpose: 'payment' | 'return', id: string, amount: number) {
  const { linkval } = payappConfig()
  if (!linkval) throw new Error('PayApp is not configured')
  return createHmac('sha256', linkval).update(`${purpose}:${id}:${amount}`).digest('hex')
}
export function trustedPayurl(raw: string) {
  const url = new URL(raw)
  if (url.protocol !== 'https:' || url.username || url.password || !(url.hostname === 'payapp.kr' || url.hostname.endsWith('.payapp.kr'))) throw new Error('Invalid PayApp URL')
  return url.toString()
}

export function payappMethod(type: string) {
  const labels: Record<string,string> = { '1':'카드', '2':'휴대폰', '4':'대면결제', '6':'계좌이체', '7':'가상계좌', '15':'카카오페이', '16':'네이버페이', '17':'등록결제', '21':'스마일페이', '22':'위챗페이', '23':'애플페이', '24':'내통장결제', '25':'토스페이', '26':'나나결제' }
  return labels[type] ? `PAYAPP:${labels[type]}` : 'PAYAPP'
}
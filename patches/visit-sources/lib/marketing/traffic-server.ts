import { createHmac, timingSafeEqual } from 'node:crypto'
import type { NextRequest, NextResponse } from 'next/server'
import type { marketingDb } from './server'
import { classifySource, isTrafficSource, type Landing, type TrafficSource } from './traffic'
const COOKIE = 'living_visit_entry'
const signature = (payload: string) => createHmac('sha256',process.env.MARKETING_SIGNING_SECRET || '').update('visit-source:'+payload).digest('hex')
export function setTrafficEntry(response: NextResponse, request: NextRequest) {
  const source = classifySource(request.headers.get('referer') || '',request.nextUrl.searchParams.get('utm_source') || '',[request.nextUrl.hostname,'xn--oi2bm5bw2c73c.com','yeongjinsangsa-865821327055.asia-northeast3.run.app'])
  const payload = Buffer.from(JSON.stringify({source,expires:Date.now()+600000})).toString('base64url')
  response.cookies.set(COOKIE,payload+'.'+signature(payload),{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',maxAge:600})
}
function entrySource(request: NextRequest): TrafficSource | null {
  const raw = request.cookies.get(COOKIE)?.value
  if (!raw || raw.length>512) return null
  const [payload,sig,...extra] = raw.split('.')
  const expected = signature(payload)
  if (extra.length || !sig || !/^[a-f0-9]{64}$/.test(sig) || !timingSafeEqual(Buffer.from(sig),Buffer.from(expected))) return null
  try { const data=JSON.parse(Buffer.from(payload,'base64url').toString());return isTrafficSource(data.source)&&data.expires>Date.now()&&data.expires<=Date.now()+600000?data.source:null } catch { return null }
}
export function clearTrafficEntry(response: NextResponse) { response.cookies.set(COOKIE,'',{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',maxAge:0}) }
export async function collectVisitSource(db: NonNullable<ReturnType<typeof marketingDb>>, request: NextRequest, value: {session:string;visitor:string}, body: {source?:unknown;landing?:unknown}) {
  const source = entrySource(request) || (isTrafficSource(body.source)?body.source:'direct')
  const landing: Landing = body.landing==='product'||body.landing==='cart'?body.landing:'home'
  // An optional report must never interrupt the established event, cart or payment flow.
  try { await db.from('marketing_visit_sources').upsert({session_id:value.session,visitor_id:value.visitor,source,landing},{onConflict:'session_id',ignoreDuplicates:true}) } catch { /* The existing visit still succeeds when optional storage is unavailable. */ }
}

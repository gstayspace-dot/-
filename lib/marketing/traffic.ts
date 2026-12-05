export const TRAFFIC_SOURCES = ['naver','youtube','google','daum','kakao','instagram','facebook','tiktok','other','direct'] as const
export type TrafficSource = typeof TRAFFIC_SOURCES[number]
export const SOURCE_LABELS: Record<TrafficSource,string> = { naver:'네이버',youtube:'유튜브',google:'구글',daum:'다음',kakao:'카카오톡·카카오',instagram:'인스타그램',facebook:'페이스북',tiktok:'틱톡',other:'기타 외부 사이트',direct:'직접 방문·경로 확인 불가' }
export type Landing = 'home' | 'product' | 'cart'
export function isTrafficSource(value: unknown): value is TrafficSource { return typeof value === 'string' && (TRAFFIC_SOURCES as readonly string[]).includes(value) }
const matches = (host: string, domain: string) => host === domain || host.endsWith('.'+domain)
export function classifySource(referrer: string, campaign: string, ownHosts: string[] = []): TrafficSource {
  const aliases: Record<string,TrafficSource> = { naver:'naver',naver_search:'naver',youtube:'youtube',youtu:'youtube',yt:'youtube',google:'google',daum:'daum',kakao:'kakao',kakaotalk:'kakao',instagram:'instagram',ig:'instagram',facebook:'facebook',fb:'facebook',tiktok:'tiktok' }
  const tag = campaign.trim().toLowerCase()
  if (Object.prototype.hasOwnProperty.call(aliases,tag)) return aliases[tag]
  if (!referrer || referrer.length > 2048) return 'direct'
  try {
    const url = new URL(referrer)
    if (!['https:','http:'].includes(url.protocol) || url.username || url.password) return 'direct'
    const host = url.hostname.toLowerCase()
    if (ownHosts.some(own=>host===own.toLowerCase())) return 'direct'
    if (matches(host,'naver.com') || matches(host,'naver.me')) return 'naver'
    if (matches(host,'youtube.com') || matches(host,'youtu.be')) return 'youtube'
    if (matches(host,'google.com') || matches(host,'google.co.kr') || matches(host,'google.co.jp')) return 'google'
    if (matches(host,'daum.net')) return 'daum'
    if (matches(host,'kakao.com') || matches(host,'kakaotalk.com')) return 'kakao'
    if (matches(host,'instagram.com')) return 'instagram'
    if (matches(host,'facebook.com') || matches(host,'fb.com') || matches(host,'fb.me')) return 'facebook'
    if (matches(host,'tiktok.com')) return 'tiktok'
    return 'other'
  } catch { return 'direct' }
}
export function landingCategory(path: string): Landing { return path.startsWith('/product/')?'product':path==='/cart'?'cart':'home' }
export function trafficClientInput() {
  if (typeof window === 'undefined') return { source:'direct' as TrafficSource, landing:'home' as Landing }
  return { source:classifySource(document.referrer,new URLSearchParams(window.location.search).get('utm_source')||'',[window.location.hostname,'xn--oi2bm5bw2c73c.com','yeongjinsangsa-865821327055.asia-northeast3.run.app']), landing:landingCategory(window.location.pathname) }
}

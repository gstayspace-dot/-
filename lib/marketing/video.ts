import { UUID } from './shared'
const YOUTUBE_ID = /^[a-zA-Z0-9_-]{11}$/
export function normalizeVideoUrl(value: unknown): string | null {
  if (value == null || value === '') return null
  if (typeof value !== 'string' || value.length > 2048) throw new Error('영상 주소를 확인해주세요.')
  let url: URL
  try { url = new URL(value.trim()) } catch { throw new Error('틱톡 또는 유튜브 영상 주소를 붙여넣어주세요.') }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) throw new Error('https://로 시작하는 영상 주소를 사용해주세요.')
  if (['youtube.com','www.youtube.com','m.youtube.com','youtu.be'].includes(url.hostname)) {
    if (url.hostname === 'youtu.be') {
      const id = url.pathname.replace(/^\/|\/$/g, '')
      if (YOUTUBE_ID.test(id)) return 'https://youtu.be/' + id
    } else {
      const shorts = url.pathname.match(/^\/shorts\/([a-zA-Z0-9_-]{11})\/?$/)
      if (shorts) return 'https://www.youtube.com/shorts/' + shorts[1]
      const id = url.searchParams.get('v') || ''
      if (url.pathname === '/watch' && YOUTUBE_ID.test(id)) return 'https://www.youtube.com/watch?v=' + id
    }
    throw new Error('유튜브 채널 주소 대신 쇼츠나 영상의 공유 링크를 넣어주세요.')
  }
  if (!['www.tiktok.com','tiktok.com','vt.tiktok.com','vm.tiktok.com'].includes(url.hostname)) throw new Error('틱톡 또는 유튜브의 영상 주소를 사용해주세요.')
  const fullVideo = /^\/@[^/]+\/video\/\d{10,25}\/?$/.test(url.pathname)
  const shortVideo = ['vt.tiktok.com','vm.tiktok.com'].includes(url.hostname) && /^\/[a-zA-Z0-9_-]{4,80}\/?$/.test(url.pathname)
  const sharedVideo = ['www.tiktok.com','tiktok.com'].includes(url.hostname) && /^\/t\/[a-zA-Z0-9_-]{4,80}\/?$/.test(url.pathname)
  if (!fullVideo && !shortVideo && !sharedVideo) throw new Error('프로필 주소 대신 영상의 공유 링크를 넣어주세요.')
  url.search = ''; url.hash = ''
  return url.toString()
}
export function videoDraft(body: Record<string, unknown>) {
  const videoUrl = normalizeVideoUrl(body.videoUrl)
  if (body.title != null && typeof body.title !== 'string') throw new Error('영상 이름을 확인해주세요.')
  let title = typeof body.title === 'string' ? body.title.trim() : ''
  if (!title && videoUrl) {
    const parsed = new URL(videoUrl)
    const platform = parsed.hostname.includes('youtu') ? '유튜브 영상 ' : '틱톡 영상 '
    title = platform + (parsed.searchParams.get('v') || parsed.pathname.split('/').filter(Boolean).pop())
  }
  if (!title || title.length > 120) throw new Error('영상 주소 또는 120자 이내의 영상 이름을 입력해주세요.')
  const productId = body.productId == null || body.productId === '' ? null : body.productId
  if (productId !== null && (typeof productId !== 'string' || !UUID.test(productId))) throw new Error('연결할 상품을 검색 결과에서 선택해주세요.')
  const managerId = body.managerId === undefined ? undefined : body.managerId === '' || body.managerId === null ? null : body.managerId
  if (managerId !== undefined && managerId !== null && (typeof managerId !== 'string' || !UUID.test(managerId))) throw new Error('등록된 담당자를 선택해주세요.')
  return { title, videoUrl, productId: productId as string | null, managerId: managerId as string | null | undefined }
}

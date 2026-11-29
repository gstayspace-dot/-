import Image from 'next/image'
import styles from './PrivateShop.module.css'
import { safeShopReturn } from '@/lib/shop-design'
export function PrivateLogo() {
  return <span className={styles.logo}><svg aria-hidden="true" viewBox="0 0 40 44" fill="none"><path d="M3 21 20 5l17 16v19H3V21Z" stroke="currentColor" strokeWidth="1.7"/><path d="M3 25v3m34-3v3" stroke="#0a0a09" strokeWidth="3"/></svg><span><strong>리빙라방</strong><small>LIVING LABANG</small></span></span>
}
function LockIcon() {
  return <svg aria-hidden="true" width="19" height="22" viewBox="0 0 20 24" fill="none"><rect x="3" y="10" width="14" height="11" rx="2" stroke="currentColor" strokeWidth="1.7"/><path d="M6 10V6a4 4 0 0 1 8 0v4M10 14v3" stroke="currentColor" strokeWidth="1.7"/></svg>
}
export default function PrivatePortal({ screen = 'cover', returnTo = '/', preview = false }: { screen?: 'cover' | 'entry'; returnTo?: string; preview?: boolean }) {
  const target = safeShopReturn(returnTo)
  const buttonContent = <><LockIcon/><span>{screen === 'cover' ? '시크릿 쇼핑 입장하기' : '쇼핑 시작하기'}</span><span aria-hidden="true">→</span></>
  return <main className={styles.portal} data-private-portal="true"><section className={styles.poster} aria-label={screen === 'cover' ? '리빙라방 한시적 오픈 안내' : '리빙라방 쇼핑 입장'}>
    <div className={styles.entranceScene} aria-hidden="true"><Image src="/private-shop/entrance-v2.webp" alt="" fill priority sizes="(max-width: 480px) 100vw, 480px" quality={90}/></div>
    <div className={styles.portalShade} aria-hidden="true"/><div className={styles.portalGlow} aria-hidden="true"/>
    <header className={styles.portalHeader}><PrivateLogo/><span className={styles.privateLabel}><LockIcon/><span>PRIVATE SHOP<small>한시적 오픈</small></span></span></header>
    <div className={styles.eyebrow}><span/>LIMITED OPEN<span/></div>
    <div className={styles.portalCopy}>
      <p className={styles.invitation}>{screen === 'cover' ? '지금, 한시적으로 열리는' : '당신을 위해 열린 특별한 공간'}</p>
      <h1>{screen === 'cover' ? <>리빙라방<br/><em>특별 쇼핑</em></> : <>어서 오세요<br/><em>리빙라방입니다</em></>}</h1>
      <p className={styles.description}>{screen === 'cover' ? <>잠시 열린 문 너머,<br/>특별한 혜택을 만나보세요.</> : <>엄선한 주방·생활용품을<br/>편안하게 둘러보세요.</>}</p>
      {preview ? <a className={styles.enterButton} href={`/admin/design/preview?mode=private&screen=${screen === 'cover' ? 'entry' : 'home'}`}>{buttonContent}</a> : screen === 'cover' ? <a className={styles.enterButton} href={'/enter?returnTo=' + encodeURIComponent(target)}>{buttonContent}</a> : <form method="post" action="/api/shop-design/enter"><input type="hidden" name="returnTo" value={target}/><button className={styles.enterButton} type="submit">{buttonContent}</button></form>}
      <p className={styles.entryNote}>별도 가입 없이 바로 입장할 수 있습니다</p>
    </div>
    <footer className={styles.portalFooter}><span/>A LITTLE LUXURY, EVERY DAY<span/></footer>
  </section></main>
}

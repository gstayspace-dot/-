import styles from './PrivateShop.module.css'
import { safeShopReturn } from '@/lib/shop-design'
export function PrivateLogo() {
  return <span className={styles.logo}><svg aria-hidden="true" viewBox="0 0 40 44" fill="none"><path d="M3 21 20 5l17 16v19H3V21Z" stroke="currentColor" strokeWidth="2"/><path d="M3 28v-4m34 4v-4" stroke="#0a0a09" strokeWidth="3"/></svg><span><strong>리빙라방</strong><small>LIVING LABANG</small></span></span>
}
export function Showroom({ compact = false }: { compact?: boolean }) {
  return <div className={`${styles.showroom} ${compact ? styles.compact : ''}`} aria-hidden="true"><div className={styles.ceiling}/><div className={styles.doorframe}><div className={styles.door}/><div className={styles.door}/><span className={styles.handles}/></div><i className={styles.lampLeft}/><i className={styles.lampRight}/><span className={styles.plantLeft}/><span className={styles.plantRight}/><div className={styles.floor}/><div className={styles.light}/><div className={styles.goldLine}/></div>
}
export default function PrivatePortal({ screen = 'cover', returnTo = '/', preview = false }: { screen?: 'cover' | 'entry'; returnTo?: string; preview?: boolean }) {
  const target = safeShopReturn(returnTo)
  return <main className={styles.portal} data-private-portal="true"><section className={styles.poster} aria-label={screen === 'cover' ? '리빙라방 한시적 오픈 안내' : '리빙라방 쇼핑 입장'}>
    <header className={styles.portalHeader}><PrivateLogo/><span className={styles.privateLabel}>PRIVATE SHOP<small>한시적 오픈 · 특별한 쇼핑</small></span></header>
    <div className={styles.eyebrow}><span/>LIMITED OPEN<span/></div>
    <Showroom/>
    <div className={styles.portalCopy}><p className={styles.invitation}>{screen === 'cover' ? '일상의 가치를 높이는 특별한 초대' : '리빙라방에 오신 것을 환영합니다'}</p>
      <h1>{screen === 'cover' ? <>지금 열리는<br/><em>특별한 쇼핑</em></> : <>당신을 위한<br/><em>시크릿 쇼핑</em></>}</h1>
      <p className={styles.description}>{screen === 'cover' ? <>정해진 기간 동안 만나는<br/>리빙라방의 특별한 혜택</> : <>주방부터 생활까지, 엄선한 상품을<br/>지금 편안하게 둘러보세요.</>}</p>
      {preview ? <a className={styles.enterButton} href={`/admin/design/preview?mode=private&screen=${screen === 'cover' ? 'entry' : 'home'}`}>{screen === 'cover' ? '시크릿 쇼핑 입장하기' : '쇼핑 시작하기'}<span aria-hidden="true">→</span></a> : screen === 'cover' ? <a className={styles.enterButton} href={'/enter?returnTo=' + encodeURIComponent(target)}>시크릿 쇼핑 입장하기<span aria-hidden="true">→</span></a> : <form method="post" action="/api/shop-design/enter"><input type="hidden" name="returnTo" value={target}/><button className={styles.enterButton} type="submit">쇼핑 시작하기<span aria-hidden="true">→</span></button></form>}
      <p className={styles.entryNote}>별도 가입 없이 바로 입장할 수 있습니다</p>
    </div>
    <footer className={styles.portalFooter}><span/>A LITTLE LUXURY, EVERY DAY<span/></footer>
  </section></main>
}

import styles from './PrivateShop.module.css'
import lounge from './SecretLounge.module.css'
export function PrivateCollection() {
  return <section className={lounge.welcome} aria-label="리빙라방 시크릿 쇼핑" data-private-welcome>
    <div className={lounge.ambient} aria-hidden="true"/>
    <span className={lounge.eyebrow}>WELCOME INSIDE</span>
    <h1>리빙라방<br/><em>시크릿 쇼핑</em></h1>
    <p>입장하신 분을 위한 특별한 공간</p>
  </section>
}
export default function PrivateStorefront({ children }: { children: React.ReactNode }) {
  return <div className={`${styles.storefront} ${lounge.lounge}`} data-private-storefront="true">{children}</div>
}

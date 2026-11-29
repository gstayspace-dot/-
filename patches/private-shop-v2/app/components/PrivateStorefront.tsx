import Image from 'next/image'
import styles from './PrivateShop.module.css'
export function PrivateCollection() {
  return <section className={styles.collection} aria-label="리빙라방 프라이빗 컬렉션">
    <Image className={styles.collectionImage} src="/private-shop/kitchen-v2.webp" alt="" fill priority sizes="(max-width: 1024px) 100vw, 1024px" quality={90}/>
    <div className={styles.collectionShade}/>
    <div className={styles.collectionCopy}><span className={styles.collectionEyebrow}>THE PRIVATE COLLECTION</span><h1>일상에 더하는<br/><em>특별한 가치</em></h1><p>주방부터 생활까지, 리빙라방의 선택</p></div>
    <div className={styles.goldLine} aria-hidden="true"/>
  </section>
}
export default function PrivateStorefront({ children }: { children: React.ReactNode }) {
  return <div className={styles.storefront} data-private-storefront="true">{children}</div>
}

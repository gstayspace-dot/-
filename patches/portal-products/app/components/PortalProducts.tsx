import styles from './PortalProducts.module.css'
import type { SearchProduct } from '@/lib/search-product-metadata'
export default function PortalProducts({ products }: { products: SearchProduct[] }) {
  if (!products.length) return null
  return <section className={styles.section} aria-labelledby="portal-products-title" data-portal-products="true">
    <p className={styles.eyebrow}><span/>LIVING LABANG PICK<span/></p>
    <h2 id="portal-products-title" className={styles.title}>리빙라방 대표 상품</h2>
    <ul className={styles.grid}>
      {products.map(product => <li key={product.id}>
        <a className={styles.card} href={`/product/${encodeURIComponent(product.id)}`}>
          {/* A plain image on this domain (direct JPEG), so search collectors can read it. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className={styles.image} src={product.image} alt={product.name} width={1000} height={1000} loading="lazy" decoding="async"/>
          <span className={styles.name}>{product.name}</span>
        </a>
      </li>)}
    </ul>
  </section>
}

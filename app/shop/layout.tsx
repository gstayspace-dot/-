import type { Metadata } from 'next'

// Retain legacy broadcast/group shopping links without promoting this duplicate
// mobile layout in search. The public /shop entrance redirects in middleware.
export const metadata: Metadata = {
  robots: { index: false, follow: true },
  alternates: { canonical: 'https://xn--oi2bm5bw2c73c.com/' },
}

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return children
}

import { redirect } from 'next/navigation'
import { readShopDesign } from '@/lib/shop-design-server'
import { safeShopReturn } from '@/lib/shop-design'
import PrivatePortal from '../components/PrivatePortal'
export const dynamic = 'force-dynamic'
export default async function Page({ searchParams }: { searchParams: { returnTo?: string } }) {
  if ((await readShopDesign()).mode === 'normal') redirect('/')
  return <PrivatePortal screen="entry" returnTo={safeShopReturn(searchParams.returnTo)} />
}

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { verifyAdminSession } from '@/lib/admin-session'
import StorefrontPage from '@/app/StorefrontPage'
import PrivatePortal from '@/app/components/PrivatePortal'
import PrivateStorefront from '@/app/components/PrivateStorefront'
export const dynamic = 'force-dynamic'
export const metadata = { robots: { index: false, follow: false } }
export default async function Preview({searchParams}:{searchParams:{mode?:string;screen?:string}}) {
  if(!await verifyAdminSession(cookies().get('admin_token')?.value)) redirect('/admin/login?from=/admin/design')
  if(searchParams.mode!=='private')return <StorefrontPage/>
  if(searchParams.screen==='home')return <PrivateStorefront><StorefrontPage privateShop/></PrivateStorefront>
  return <PrivatePortal screen={searchParams.screen==='entry'?'entry':'cover'} preview/>
}

'use client'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import CatalogDrawer from './CatalogDrawer'
import CustomerExitGuard from './CustomerExitGuard'
import OrderAlertGlobal from './OrderAlertGlobal'
import MarketingTracker from './MarketingTracker'
export default function AppServices() {
  const pathname = usePathname()
  const [portal,setPortal] = useState(false)
  useEffect(() => { setPortal(Boolean(document.querySelector('[data-private-portal]'))) },[pathname])
  if (pathname === '/live/overlay') return null
  return <>{!portal && pathname !== '/enter' && <CatalogDrawer />}<CustomerExitGuard /><OrderAlertGlobal /><MarketingTracker /></>
}

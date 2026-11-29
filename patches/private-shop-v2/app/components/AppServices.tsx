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
  useEffect(() => {
    function check() { setPortal(Boolean(document.querySelector('[data-private-portal]'))) }
    check()
    const observer = new MutationObserver(check)
    observer.observe(document.body, { childList: true, subtree: true })
    return () => observer.disconnect()
  },[pathname])
  if (pathname === '/live/overlay') return null
  return <>{!portal && pathname !== '/enter' && <CatalogDrawer />}<CustomerExitGuard /><OrderAlertGlobal /><MarketingTracker /></>
}

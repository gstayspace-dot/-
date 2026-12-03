type CustomerRouter = { back: () => void; push: (href: string) => void }
type BrowserNavigation = EventTarget & { canGoBack: boolean }
type NavigateDetails = Event & { destination?: { url: string }; downloadRequest?: string | null; signal?: AbortSignal }
export const CUSTOMER_EXIT_MESSAGE = '리빙라방 홈페이지를 나가시겠습니까?\n취소를 누르면 쇼핑을 계속할 수 있습니다.'
let allowedUntil = 0
let paymentRequests = 0
let confirmation: (() => Promise<boolean>) | null = null
export function registerCustomerExitConfirmation(ask: () => Promise<boolean>) {
  confirmation = ask
  return () => { if (confirmation === ask) confirmation = null }
}
function askToLeave(win: Window, leave: () => void) {
  if (confirmation) { void confirmation().then(approved => { if (approved) leave() }); return }
  if (win.confirm(CUSTOMER_EXIT_MESSAGE)) leave()
}

export function isCustomerRoute(path: string) {
  return !/^\/(admin|api|payment)(\/|$)/.test(path) && !/^\/live\/overlay(\/|$)/.test(path)
}
export function isOwnDestination(href: string, origin: string) {
  try { return new URL(href, origin).origin === origin } catch { return false }
}
function navigation(win: Window) { return (win as Window & { navigation?: BrowserNavigation }).navigation }
export function allowCustomerDeparture() { allowedUntil = Date.now() + 2000 }
function isAllowed() { return paymentRequests > 0 || Date.now() < allowedUntil }
/** An already-confirmed payment handoff must not receive an extra exit prompt. */
export async function withCustomerPayment<T>(action: () => T | Promise<T>): Promise<T> {
  paymentRequests++
  try { return await action() } finally { paymentRequests-- }
}

type OwnedEntry = { depth: number; baseOwn: boolean }
const ENTRY_MARKER = '__livingCustomerHistoryV1'
const trackedWindows = new WeakMap<Window, { active: boolean; previous: () => boolean }>()
function trackCustomerHistory(win: Window, doc: Document) {
  const existing = trackedWindows.get(win)
  if (existing) { existing.active = true; return existing }
  const history = win.history
  const read = (): OwnedEntry | null => {
    const entry = history.state?.[ENTRY_MARKER] as OwnedEntry | undefined
    return entry && Number.isSafeInteger(entry.depth) && entry.depth >= 0 && typeof entry.baseOwn === 'boolean' ? entry : null
  }
  const initial: OwnedEntry = { depth: 0, baseOwn: Boolean(doc.referrer && isOwnDestination(doc.referrer, win.location.origin)) }
  const tracker = { active: true, previous: () => { const entry = read(); return entry ? entry.depth > 0 || entry.baseOwn : initial.baseOwn } }
  trackedWindows.set(win, tracker)
  const attach = (data: unknown, entry: OwnedEntry) => data === null || data === undefined || (typeof data === 'object' && !Array.isArray(data)) ? { ...(data as Record<string, unknown> | null), [ENTRY_MARKER]: entry } : data
  const push = history.pushState, replace = history.replaceState
  if (typeof push !== 'function' || typeof replace !== 'function') return tracker
  history.pushState = function(data: unknown, unused: string, url?: string | URL | null) {
    if (!tracker.active) return push.call(history, data, unused, url)
    const current = read() ?? initial
    return push.call(history, attach(data, { depth: current.depth + 1, baseOwn: current.baseOwn }), unused, url)
  }
  history.replaceState = function(data: unknown, unused: string, url?: string | URL | null) {
    return replace.call(history, tracker.active ? attach(data, read() ?? initial) : data, unused, url)
  }
  // Mark the existing entry, never add a dummy entry or store customer/URL data.
  try { if (!read()) history.replaceState(history.state, '') } catch { /* optional metadata; older/private browsers may reject history writes */ }
  return tracker
}

/** Is the entry behind the current one a page of this site? (Back then stays inside the homepage.) */
function hasOwnPrevious(win: Window, doc: Document) {
  const nav = navigation(win)
  if (typeof nav?.canGoBack === 'boolean') return nav.canGoBack
  return trackedWindows.get(win)?.previous() ?? Boolean(doc.referrer && isOwnDestination(doc.referrer, win.location.origin))
}

export function customerBack(router: CustomerRouter, fallback = '/') {
  if (window.history.length <= 1) { router.push(fallback); return }
  // The previous page may be another document: browsers ask beforeunload before they report the destination.
  if (hasOwnPrevious(window, document)) { allowCustomerDeparture(); router.back(); return }
  askToLeave(window, () => { allowCustomerDeparture(); router.back() })
}

/** No synthetic history entries: cancelling an exit never traps browser Back. */
export function installCustomerExitGuard(win: Window, doc: Document) {
  const tracker = trackCustomerHistory(win, doc)
  let internalNavigation = false
  let resetTimer: ReturnType<typeof setTimeout> | undefined
  const reset = () => { internalNavigation = false; allowedUntil = 0 }
  const allowInternal = () => {
    internalNavigation = true
    clearTimeout(resetTimer)
    resetTimer = setTimeout(reset, 2000)
  }
  const beforeUnload = (event: BeforeUnloadEvent) => {
    // Browser Back to an earlier page of this site fires beforeunload before any navigate event,
    // so the prompt is kept for the first homepage page of the tab, where Back really leaves the site.
    if (internalNavigation || isAllowed() || hasOwnPrevious(win, doc)) return
    event.preventDefault()
    event.returnValue = CUSTOMER_EXIT_MESSAGE
  }
  const navigate = (event: Event) => {
    const next = event as NavigateDetails
    const url = next.destination?.url ?? ''
    internalNavigation = isAllowed() || Boolean(next.downloadRequest) || Boolean(url && (isOwnDestination(url, win.location.origin) || /^(tel|mailto):/i.test(url)))
    allowedUntil = 0
    next.signal?.addEventListener('abort', reset, { once: true })
  }
  const click = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    const target = event.target as Element | null
    const link = typeof target?.closest === 'function' ? target.closest('a[href]') as HTMLAnchorElement | null : null
    if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return
    if (/^(tel|mailto):/i.test(link.href)) { allowInternal(); return }
    if (!/^https?:/i.test(link.href)) return
    if (isOwnDestination(link.href, win.location.origin)) { allowInternal(); return }
    if (isAllowed()) return
    if (confirmation) {
      event.preventDefault(); event.stopPropagation()
      askToLeave(win, () => { allowCustomerDeparture(); link.click() })
      return
    }
    if (!win.confirm(CUSTOMER_EXIT_MESSAGE)) { event.preventDefault(); event.stopPropagation(); return }
    allowCustomerDeparture()
  }
  const submit = (event: Event) => {
    const form = event.target as HTMLFormElement | null
    if (form?.action && isOwnDestination(form.action, win.location.origin)) allowInternal()
  }
  // popstate is a same-document Back/Forward. Next.js reloads the page when the entry lacks its
  // router state (__NA); only that reload is let through, so a quick second Back still asks.
  const popstate = () => {
    const state = win.history.state as { __NA?: unknown } | null
    if (state && typeof state === 'object' && !state.__NA) allowInternal()
    else reset()
  }
  const nav = navigation(win)
  win.addEventListener('beforeunload', beforeUnload)
  win.addEventListener('pageshow', reset)
  win.addEventListener('popstate', popstate)
  doc.addEventListener('click', click, true)
  doc.addEventListener('submit', submit, true)
  nav?.addEventListener('navigate', navigate)
  nav?.addEventListener('navigatesuccess', reset)
  nav?.addEventListener('navigateerror', reset)
  return () => {
    tracker.active = false
    clearTimeout(resetTimer)
    win.removeEventListener('beforeunload', beforeUnload)
    win.removeEventListener('pageshow', reset)
    win.removeEventListener('popstate', popstate)
    doc.removeEventListener('click', click, true)
    doc.removeEventListener('submit', submit, true)
    nav?.removeEventListener('navigate', navigate)
    nav?.removeEventListener('navigatesuccess', reset)
    nav?.removeEventListener('navigateerror', reset)
  }
}

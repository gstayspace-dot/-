type CatalogWindow = Pick<Window, 'history' | 'location'>
const writes = new WeakMap<CatalogWindow, number>()
/** Scroll restoration is optional. WebKit limits shared push/replaceState writes. */
export function saveCatalogPosition(win: CatalogWindow, count: number, scroll: number, now = Date.now()): boolean {
  if (now - (writes.get(win) ?? -Infinity) < 1000) return false
  const previous = win.history.state?.livingCatalog
  if (previous?.count === count && previous?.scroll === scroll) return false
  writes.set(win, now)
  try {
    win.history.replaceState({ ...win.history.state, livingCatalog: { count, scroll } }, '')
    return true
  } catch { return false }
}

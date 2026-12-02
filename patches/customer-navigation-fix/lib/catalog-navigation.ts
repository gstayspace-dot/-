export type CatalogView = {
  tab: 'live' | 'new' | 'best' | 'brand' | 'all'
  brand: string
  category: string
  query: string
  sort: string
}

export const DEFAULT_CATALOG_VIEW: CatalogView = { tab: 'all', brand: '', category: '', query: '', sort: 'recommended' }

export function readCatalogView(search: string): CatalogView {
  const params = new URLSearchParams(search)
  const tab = params.get('tab') || 'all'
  const view: CatalogView = { ...DEFAULT_CATALOG_VIEW,
    tab: ['all', 'live', 'new', 'best', 'brand'].includes(tab) ? tab as CatalogView['tab'] : 'all',
    query: (params.get('q') || '').trim(), category: params.get('category') || '', brand: params.get('brand') || '',
    sort: ['recommended', 'new', 'price-low', 'price-high'].includes(params.get('sort') || '') ? params.get('sort')! : 'recommended',
  }
  if (view.query) { view.tab = 'all'; view.category = ''; view.brand = '' }
  else if (view.category) { view.tab = 'all'; view.brand = '' }
  else if (view.tab !== 'brand') view.brand = ''
  if (view.tab === 'new') view.sort = 'new'
  return view
}

export function catalogViewUrl(view: CatalogView, search = '') {
  const params = new URLSearchParams(search)
  for (const key of ['tab', 'brand', 'category', 'q', 'sort']) params.delete(key)
  if (view.tab !== 'all') params.set('tab', view.tab)
  if (view.brand) params.set('brand', view.brand)
  if (view.category) params.set('category', view.category)
  if (view.query) params.set('q', view.query)
  if (view.sort !== 'recommended') params.set('sort', view.sort)
  const queryString = params.toString()
  return `/${queryString ? `?${queryString}` : ''}`
}

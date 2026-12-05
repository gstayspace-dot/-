import { storefrontCategory } from './catalog-category'

export function catalogFilters(params: URLSearchParams) {
  const q = (params.get('q') || '').trim()
  const category = (params.get('category') || '').trim()
  const brand = (params.get('brand') || '').trim()
  const tab = ['all','live','new','best','brand'].includes(params.get('tab') || '') ? params.get('tab')! : 'all'
  const requested = params.get('mode')
  const mode = ['search','category','brand','tab'].includes(requested || '') ? requested! : q ? 'search' : brand ? 'brand' : category ? 'category' : 'tab'
  return {
    mode,
    q: mode === 'search' ? q : '',
    category: mode === 'category' && category ? storefrontCategory(category) : '',
    brand: mode === 'brand' ? brand : '',
    tab: mode === 'tab' ? tab : 'all',
  }
}

export function searchableText(value: string) {
  return value.normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, '')
}

type SearchProduct = { id: string; name: string; brand?: string | null; category?: string | null }
export function matchesAdminProductSearch(product: SearchProduct, query: string): boolean {
  const normalize = (text: string) => text.normalize('NFKC').toLocaleLowerCase('ko-KR').trim()
  const tokens = normalize(query).split(/\s+/).filter(Boolean)
  const fields = [product.id, product.name, product.brand, product.category].filter((field): field is string => typeof field === 'string').map(normalize)
  return tokens.every(token => fields.some(field => field.includes(token)))
}

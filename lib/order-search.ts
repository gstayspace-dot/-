type SearchableOrder = {
  id: string; customer_name?: string | null; customer_phone?: string | null
  recipient_name?: string | null; recipient_phone?: string | null
  items?: { product_name?: string | null; option_label?: string | null }[]
}
const normalize = (value: string) => value.normalize('NFKC').toLocaleLowerCase('ko-KR').trim()
export function matchesOrderSearch(order: SearchableOrder, query: string): boolean {
  const tokens = normalize(query).split(/\s+/).filter(Boolean)
  if (!tokens.length) return true
  const fields = [order.id, order.customer_name, order.recipient_name,
    order.customer_phone, order.recipient_phone,
    ...(order.items ?? []).flatMap(item => [item.product_name, item.option_label])]
    .filter((value): value is string => typeof value === 'string').map(normalize)
  const phones = [order.customer_phone, order.recipient_phone].filter(Boolean).map(value => value!.replace(/\D/g, ''))
  return tokens.every(token => {
    const text = token.replace(/^#/, '')
    if (!text) return false
    if (fields.some(field => field.includes(text))) return true
    const digits = /^[\d()+-]+$/.test(token) ? token.replace(/\D/g, '') : ''
    return !!digits && phones.some(phone => phone.includes(digits))
  })
}

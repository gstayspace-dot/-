// Options typed on the representative product's page become real (auto-created)
// products, so cart pricing, stock, supplier shipping and order management keep
// working unchanged. Only their creation and editing happen on one page.
export type QuickOptionKind = 'variants' | 'addons'
export type QuickOptionRow = {
  key: string
  kind: QuickOptionKind
  productId?: string
  created?: boolean
  label: string
  livePrice: string
  quantity: string
}
export type QuickOptionPayloadRow = { kind: QuickOptionKind; productId?: string; label: string; livePrice: number; quantity: number }
export type QuickOptionPayload = { version: string; optionLabel?: string; rows: QuickOptionPayloadRow[] }

export const QUICK_OPTION_LIMIT = 100
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

let sequence = 0
export function newQuickOptionRow(kind: QuickOptionKind = 'variants'): QuickOptionRow {
  sequence += 1
  return { key: `new-${Date.now()}-${sequence}`, kind, label: '', livePrice: '', quantity: '' }
}

const leadingTag = (text: string) => /^\[[^\]]*\]/.exec(text)?.[0] ?? ''
const firstWord = (text: string) => text.replace(/^\[[^\]]*\]/, '').trim().split(/[\s_/]+/)[0] ?? ''

/**
 * Product name for an auto-created option. A short label ("화이트") gets the
 * representative name in front ("보겐 도마 / 화이트"); a label that is already a
 * full product name ("쉬젤 올뉴 ... 궁중팬_28cm" under "쉬젤 올뉴 ... 풀셋트") is
 * used as is, so carts and orders do not show the product title twice.
 */
export function quickOptionName(base: string, label: string) {
  const name = base.trim(), option = label.trim()
  const tag = leadingTag(name), word = firstWord(name)
  let result = `${name} / ${option}`
  if (tag && option.startsWith(tag)) result = option
  else if (word.length >= 2 && firstWord(option) === word) result = tag && !leadingTag(option) ? `${tag} ${option}` : option
  return result.slice(0, 300)
}

function wholeNumber(value: unknown) {
  if (value === '' || value == null || !['string', 'number'].includes(typeof value)) return null
  const number = Number(value)
  return Number.isSafeInteger(number) && number >= 0 && number <= 2147483647 ? number : null
}

/** Returns a Korean message for the first invalid row, or '' when all rows are usable. */
export function quickOptionRowsError(rows: Array<Pick<QuickOptionRow, 'kind' | 'label' | 'livePrice' | 'quantity'>>) {
  if (rows.length > QUICK_OPTION_LIMIT) return `옵션은 최대 ${QUICK_OPTION_LIMIT}개까지 만들 수 있습니다.`
  const seen = new Set<string>()
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index]
    const label = String(row.label ?? '').trim()
    const where = `${row.kind === 'addons' ? '추가 구성' : '옵션'} ${index + 1}번째 줄`
    if (row.kind !== 'variants' && row.kind !== 'addons') return `${where}의 구분을 선택해주세요.`
    if (!label) return `${where}의 이름을 입력해주세요.`
    if (label.length > 200) return `${where}의 이름은 200자 이내로 입력해주세요.`
    if (wholeNumber(row.livePrice) === null) return `${where}의 판매가를 0 이상의 숫자로 입력해주세요.`
    if (wholeNumber(row.quantity) === null) return `${where}의 재고를 0 이상의 숫자로 입력해주세요.`
    const unique = `${row.kind}:${label}`
    if (seen.has(unique)) return `같은 이름의 옵션이 두 번 있습니다: ${label}`
    seen.add(unique)
  }
  return ''
}

export function toQuickOptionPayload(rows: QuickOptionRow[], version: string, optionLabel?: string): QuickOptionPayload {
  return {
    version,
    ...(optionLabel !== undefined ? { optionLabel: optionLabel.trim() } : {}),
    rows: rows.map(row => ({
      kind: row.kind,
      ...(row.productId ? { productId: row.productId } : {}),
      label: row.label.trim(),
      livePrice: Number(row.livePrice),
      quantity: Number(row.quantity),
    })),
  }
}

export function parseQuickOptionPayload(body: unknown): QuickOptionPayload | { error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: '옵션 정보를 확인해주세요.' }
  const value = body as Record<string, unknown>
  if (typeof value.version !== 'string') return { error: '옵션 정보를 다시 불러온 뒤 저장해주세요.' }
  if (value.optionLabel !== undefined && (typeof value.optionLabel !== 'string' || value.optionLabel.trim().length > 40)) return { error: '옵션 종류 이름은 40자 이내로 입력해주세요.' }
  if (!Array.isArray(value.rows)) return { error: '옵션 목록을 확인해주세요.' }
  const rows = value.rows as Array<Record<string, unknown>>
  if (rows.some(row => !row || typeof row !== 'object')) return { error: '옵션 목록을 확인해주세요.' }
  const message = quickOptionRowsError(rows.map(row => ({ kind: row.kind as QuickOptionKind, label: String(row.label ?? ''), livePrice: row.livePrice as string, quantity: row.quantity as string })))
  if (message) return { error: message }
  const ids = rows.map(row => row.productId).filter(id => id !== undefined)
  if (ids.some(id => typeof id !== 'string' || !UUID.test(id) || id.startsWith('00000000-')) || new Set(ids).size !== ids.length) return { error: '옵션 상품 정보를 다시 불러온 뒤 저장해주세요.' }
  return {
    version: value.version,
    ...(typeof value.optionLabel === 'string' ? { optionLabel: value.optionLabel.trim() } : {}),
    rows: rows.map(row => ({
      kind: row.kind as QuickOptionKind,
      ...(typeof row.productId === 'string' ? { productId: row.productId } : {}),
      label: String(row.label).trim(),
      livePrice: Number(row.livePrice),
      quantity: Number(row.quantity),
    })),
  }
}

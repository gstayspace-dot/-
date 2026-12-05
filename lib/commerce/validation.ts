import { CommerceError } from './errors'
import type { Selection } from './types'

export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new CommerceError('INVALID_BODY', '요청 형식을 확인해 주세요.')
  return value as Record<string, unknown>
}
export function integer(value: unknown, name: string, min = 0, max = 2_000_000_000): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) throw new CommerceError('INVALID_NUMBER', `${name} 값을 확인해 주세요.`)
  return value
}
export function text(value: unknown, name: string, max = 200, allowEmpty = false): string {
  if (typeof value !== 'string' || value.length > max || (!allowEmpty && !value.trim())) throw new CommerceError('INVALID_TEXT', `${name} 값을 확인해 주세요.`)
  return value.trim()
}
export function uuid(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw new CommerceError('INVALID_ID', '식별자가 올바르지 않습니다.')
  return value.toLowerCase()
}
export function selections(value: unknown): Selection[] {
  if (!Array.isArray(value) || !value.length || value.length > 100) throw new CommerceError('INVALID_ITEMS', '상품은 1~100행까지 선택할 수 있습니다.')
  const ids = new Set<string>()
  return value.map(raw => {
    const row = object(raw)
    const lineId = text(row.lineId, '상품 행', 80)
    if (!/^[\w-]+$/.test(lineId) || ids.has(lineId)) throw new CommerceError('DUPLICATE_LINE', '상품 행 식별자가 중복되거나 올바르지 않습니다.')
    ids.add(lineId)
    if (row.addons !== undefined && (!Array.isArray(row.addons) || row.addons.length > 30)) throw new CommerceError('INVALID_ADDONS', '추가상품 선택을 확인해 주세요.')
    const addonIds = new Set<string>()
    const addons = ((row.addons ?? []) as unknown[]).map(rawAddon => {
      const addon = object(rawAddon); const addonId = uuid(addon.addonId)
      if (addonIds.has(addonId)) throw new CommerceError('DUPLICATE_ADDON', '동일 행의 추가상품은 수량으로 합쳐 주세요.')
      addonIds.add(addonId)
      return { addonId, quantity: integer(addon.quantity, '추가상품 수량', 1, 9999) }
    })
    return { lineId, productId: uuid(row.productId), optionId: row.optionId == null ? null : uuid(row.optionId), quantity: integer(row.quantity, '수량', 1, 9999), addons }
  })
}

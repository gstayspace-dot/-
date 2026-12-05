import type { Product } from '../types'
import { integer, text } from './validation'

export type OptionDraft = { key: string; id?: string; option_name: string; option_value: string; additional_price: string; stock: string; is_active: boolean }
export type AddonDraft = { key: string; id?: string; addon_name: string; price: string; stock: string; is_active: boolean }
export type ProductCommerceDraft = { supplierId: string; options: OptionDraft[]; addons: AddonDraft[] }
export function emptyCommerceDraft(): ProductCommerceDraft { return { supplierId: '', options: [], addons: [] } }
export function commerceDraft(product: Product): ProductCommerceDraft {
  return {
    supplierId: product.supplierId ?? '',
    options: (product.options ?? []).map(o => ({ key: o.id, id: o.id, option_name: o.option_name, option_value: o.option_value, additional_price: String(o.additional_price), stock: String(o.stock), is_active: o.is_active })),
    addons: (product.addons ?? []).map(a => ({ key: a.id, id: a.id, addon_name: a.addon_name, price: String(a.price), stock: String(a.stock), is_active: a.is_active })),
  }
}
export function numericField(value: string, name: string) {
  if (!/^\d+$/.test(value.trim())) throw new Error(`${name}은 0 이상의 정수로 입력해 주세요.`)
  return integer(Number(value), name)
}
export function commercePayload(draft: ProductCommerceDraft) {
  if (!draft.supplierId) throw new Error('거래처를 선택해 주세요.')
  const names = new Set<string>()
  const options = draft.options.map(o => {
    const name = text(o.option_name, '옵션명'); const value = text(o.option_value, '옵션값')
    const pair = JSON.stringify([name, value])
    if (names.has(pair)) throw new Error('같은 옵션명과 옵션값은 한 행으로 관리해 주세요.')
    names.add(pair)
    return { ...(o.id ? { id: o.id } : {}), option_name: name, option_value: value, additional_price: numericField(o.additional_price, '옵션 추가금'), stock: numericField(o.stock, '옵션 재고'), is_active: o.is_active }
  })
  const addonNames = new Set<string>()
  const addons = draft.addons.map(a => {
    const name = text(a.addon_name, '추가상품명')
    if (addonNames.has(name)) throw new Error('같은 추가 구성상품은 한 행으로 관리해 주세요.')
    addonNames.add(name)
    return { ...(a.id ? { id: a.id } : {}), addon_name: name, price: numericField(a.price, '추가상품 가격'), stock: numericField(a.stock, '추가상품 재고'), is_active: a.is_active }
  })
  return { supplierId: draft.supplierId, options, addons }
}

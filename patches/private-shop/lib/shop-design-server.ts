import 'server-only'
import { cache } from 'react'
import { receiptDb } from './receipt-db'
import { NORMAL_DESIGN, type ShopDesign, type DesignMode } from './shop-design'
export async function loadShopDesign(strict = false): Promise<ShopDesign> {
  const db = receiptDb()
  if (!db) { if (strict) throw Error('디자인 설정 DB 연결을 확인해주세요.'); return NORMAL_DESIGN }
  const { data, error } = await db.from('storefront_design_settings').select('mode,revision,updated_at').eq('singleton', true).maybeSingle()
  if (error || !data) { if (strict) throw Error('디자인 설정 테이블 준비가 필요합니다.'); return NORMAL_DESIGN }
  if (!['normal','private'].includes(data.mode) || !Number.isSafeInteger(data.revision)) throw Error('디자인 설정을 확인해주세요.')
  return { mode: data.mode, revision: data.revision, updatedAt: data.updated_at }
}
// React cache deduplicates within one server render, never across requests/instances.
export const readShopDesign = cache(() => loadShopDesign())
export async function saveShopDesign(mode: DesignMode, revision: number, username: string) {
  const db = receiptDb()
  if (!db) throw Error('디자인 설정 DB 연결을 확인해주세요.')
  const { data, error } = await db.from('storefront_design_settings').update({ mode, revision: revision + 1, updated_at: new Date().toISOString(), updated_by: username }).eq('singleton', true).eq('revision', revision).select('mode,revision,updated_at').maybeSingle()
  if (error) throw Error('디자인 설정을 저장하지 못했습니다.')
  if (!data) return null
  return { mode: data.mode, revision: data.revision, updatedAt: data.updated_at } as ShopDesign
}

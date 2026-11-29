export type DesignMode = 'normal' | 'private'
export type ShopDesign = { mode: DesignMode; revision: number; updatedAt: string | null }
export const NORMAL_DESIGN: ShopDesign = { mode: 'normal', revision: 0, updatedAt: null }
export const ENTRY_COOKIE = 'living_private_entry'
export function designMode(value: unknown): value is DesignMode { return value === 'normal' || value === 'private' }
export function safeShopReturn(value: unknown) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || /[\\\r\n]/.test(value)) return '/'
  try {
    const url = new URL(value, 'https://shop.invalid')
    if (url.origin !== 'https://shop.invalid' || url.pathname !== '/') return '/'
    return url.pathname + url.search
  } catch { return '/' }
}

import type { Product } from './types'

export function productValidationError(body: Record<string, unknown>) {
  if (typeof body.name !== 'string' || !body.name.trim()) return '상품명을 입력해주세요.'
  for (const [key, label] of [['originalPrice','정상가'],['livePrice','판매가'],['quantity','판매 수량']]) {
    const value = body[key]
    if (value === '' || value == null || !['string','number'].includes(typeof value)) return `${label}를 입력해주세요.`
    const number = Number(value)
    if (!Number.isSafeInteger(number) || number < 0 || number > 2147483647) return `${label}는 0 이상의 정수로 입력해주세요.`
  }
  for (const key of ['isVisible','isBest','isLive']) if (body[key] !== undefined && typeof body[key] !== 'boolean') return '상품 노출 설정을 확인해주세요.'
  const image = String(body.imageUrl ?? '').trim()
  if (image && !image.startsWith('/') && !image.startsWith('data:image/')) {
    try { if (!['http:','https:'].includes(new URL(image).protocol)) return '이미지 주소는 https:// 주소 또는 업로드한 이미지를 사용해주세요.' } catch { return '이미지 주소를 확인해주세요.' }
  }
  return ''
}

export function productMeta(product: Product) {
  return { brand: product.brand, category: product.category, isVisible: product.isVisible, isBest: product.isBest === true }
}
export const PRODUCT_META_WARNING = '상품 내용은 저장됐지만 메인 분류 반영에 실패했습니다. 입력 내용은 유지했으니 저장을 다시 눌러주세요. 중복 상품은 등록되지 않습니다.'

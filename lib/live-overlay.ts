export type LiveProduct = {
  id: string
  name: string
  image_url: string
  original_price: number
  sale_price: number
  discount_amount: number
  discount_percent: number
  error: string | null
}
export type LiveCurrent = {
  visible: boolean
  product: LiveProduct | null
  revision: number
  error: string | null
}
export const won = (value: number) => `${value.toLocaleString('ko-KR')}원`
export function priceError(original: unknown, sale: unknown) {
  if (typeof original !== 'number' || typeof sale !== 'number' || !Number.isSafeInteger(original) || !Number.isSafeInteger(sale) || original <= 0 || sale < 0 || sale > original) return '가격 데이터 오류'
  return null
}

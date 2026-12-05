export type ImportProduct = { id: string; name: string; livePrice: number }
export type ConsultationDraft = {
  name: string; phone: string; address: string; detailAddress: string; request: string
  items: { keyword: string; quantity: number | null; option: string; note: string }[]
  warnings: string[]
}
export type ReviewedConsultation = {
  sourceId: string; name: string; phone: string; address: string; detailAddress: string; request: string
  items: { product: ImportProduct; quantity: number }[]
}

const str = { type: 'string' }
export const consultationSchema = {
  type: 'object', additionalProperties: false,
  properties: {
    name: str, phone: str, address: str, detailAddress: str, request: str,
    items: { type: 'array', items: { type: 'object', additionalProperties: false,
      properties: { keyword: str, quantity: { type: ['integer', 'null'] }, option: str, note: str },
      required: ['keyword', 'quantity', 'option', 'note'] } },
    warnings: { type: 'array', items: str },
  }, required: ['name', 'phone', 'address', 'detailAddress', 'request', 'items', 'warnings'],
}

export function validateConsultation(value: unknown): ConsultationDraft {
  if (!value || typeof value !== 'object') throw new Error('Invalid draft')
  const d = value as Record<string, unknown>
  const text = (v: unknown, max: number) => { if (typeof v !== 'string' || v.length > max) throw new Error('Invalid text'); return v.trim() }
  if (!Array.isArray(d.items) || d.items.length > 20 || !Array.isArray(d.warnings) || d.warnings.length > 30) throw new Error('Invalid lists')
  const items = d.items.map((raw: unknown) => {
    if (!raw || typeof raw !== 'object') throw new Error('Invalid item')
    const item = raw as Record<string, unknown>
    if (item.quantity !== null && (!Number.isSafeInteger(item.quantity) || Number(item.quantity) < 1 || Number(item.quantity) > 999)) throw new Error('Invalid quantity')
    return { keyword: text(item.keyword, 100), quantity: item.quantity as number | null, option: text(item.option, 200), note: text(item.note, 500) }
  })
  return { name: text(d.name, 100), phone: text(d.phone, 50), address: text(d.address, 500), detailAddress: text(d.detailAddress, 200), request: text(d.request, 1000), items, warnings: d.warnings.map(v => text(v, 500)) }
}

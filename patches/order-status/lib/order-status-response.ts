import type { DbOrder } from './supabaseClient'
import type { ReceiptSummary } from './receipt-types'

export type SavedOrderStatus = Pick<DbOrder,'id'|'status'> & Partial<Pick<DbOrder,'payment_method'|'payment_amount'|'payment_confirmed_at'>>
type StatusResult = { receipt?: ReceiptSummary | null; warning?: string }
export async function readOrderStatusResponse(response: Response, expected: { id:string; status:string }, onSaved: (order:SavedOrderStatus)=>void):Promise<StatusResult> {
  if (!response.ok) {
    const data=await response.json().catch(()=>null)
    throw new Error(data?.error || '주문 상태를 저장하지 못했습니다. 목록을 확인해주세요.')
  }
  const apply=(order:SavedOrderStatus) => {
    if (!order || order.id!==expected.id || order.status!==expected.status) throw new Error('주문 상태 응답을 확인해주세요.')
    onSaved(order)
  }
  if (!response.headers.get('Content-Type')?.includes('application/x-ndjson')) {
    const data=await response.json()
    if (!data.ok) throw new Error(data.error || '주문 상태 저장 결과를 확인해주세요.')
    apply(data.order || expected)
    return {receipt:data.receipt,warning:data.warning}
  }
  const reader=response.body?.getReader()
  if (!reader) throw new Error('주문 상태 응답을 확인하지 못했습니다.')
  const decoder=new TextDecoder();let buffer='',saved=false,complete=false,result:StatusResult={}
  const line=(raw:string) => {
    if (!raw.trim()) return
    const event=JSON.parse(raw)
    if (event.type==='saved' && !saved) {apply(event.order);saved=true}
    else if (event.type==='complete' && saved) {result={receipt:event.receipt,warning:event.warning};complete=true}
    else throw new Error('주문 상태 응답 순서를 확인해주세요.')
  }
  try {
    for (;;) {
      const {value,done}=await reader.read()
      if (done) {buffer+=decoder.decode();break}
      buffer+=decoder.decode(value,{stream:true})
      let end:number
      while ((end=buffer.indexOf('\n'))>=0) {line(buffer.slice(0,end));buffer=buffer.slice(end+1)}
    }
    if (buffer.trim()) line(buffer)
    if (!saved || !complete) throw new Error(saved ? '상태는 저장되었으나 후속 처리 결과를 확인하지 못했습니다.' : '저장 결과를 확인하지 못했습니다. 목록을 새로고침해주세요.')
    return result
  } finally {reader.releaseLock()}
}

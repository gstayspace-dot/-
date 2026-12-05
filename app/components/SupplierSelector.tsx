'use client'
import { useEffect, useState } from 'react'
import type { ShippingSupplier } from '@/lib/shipping-quote'

export default function SupplierSelector({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const [suppliers, setSuppliers] = useState<ShippingSupplier[]>([])
  const [name, setName] = useState('')
  const [fee, setFee] = useState('4000')
  const [editing, setEditing] = useState('')
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function load() {
    setError('')
    try {
      const response = await fetch('/api/admin/suppliers', { cache: 'no-store' }), data = await response.json()
      if (!response.ok) throw new Error(data.error)
      setSuppliers(data.suppliers)
    } catch (error) { setError(error instanceof Error ? error.message : '배송처 조회 실패') }
  }
  useEffect(() => { void load() }, [])
  async function save() {
    if (busy) return
    setBusy(true); setError('')
    try {
      const response = await fetch('/api/admin/suppliers', { method: editing ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: editing || undefined, name, shippingFee: Number(fee) }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error)
      await load(); onChange(data.id); setOpen(false); setEditing(''); setName(''); setFee('4000')
    } catch (error) { setError(error instanceof Error ? error.message : '배송처 저장 실패') }
    finally { setBusy(false) }
  }
  return <div className="rounded-xl border border-blue-100 bg-blue-50/40 p-3 space-y-2">
    <label htmlFor="product-supplier" className="block text-xs font-semibold text-gray-600">배송처</label>
    <select id="product-supplier" value={value} onChange={e => onChange(e.target.value)} disabled={busy || !!error} className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm bg-white">
      <option value="">기본배송 (배송처 미지정)</option>
      {value && !suppliers.some(supplier => supplier.id === value) && <option value={value}>기존 배송처 (조회 중)</option>}
      {suppliers.map(supplier => <option key={supplier.id} value={supplier.id}>{supplier.name} · 배송비 {supplier.shipping_fee.toLocaleString()}원</option>)}
    </select>
    <p className="text-xs text-gray-500">같은 배송처의 상품 합계 50,000원 이상 무료배송. 배송처가 다르면 배송비를 각각 계산합니다.</p>
    <div className="flex gap-3 text-xs"><button type="button" onClick={() => { setEditing(''); setName(''); setFee('4000'); setOpen(!open) }} className="text-blue-700 underline">배송처 추가</button>
      {value && <button type="button" className="text-blue-700 underline" onClick={() => { const selected = suppliers.find(s => s.id === value); if (selected) { setEditing(value); setName(selected.name); setFee(String(selected.shipping_fee)); setOpen(true) } }}>선택 배송처 수정</button>}
    </div>
    {open && <div className="grid gap-2 sm:grid-cols-[1fr_130px_auto]">
      <input aria-label="배송처명" value={name} onChange={e => setName(e.target.value)} placeholder="배송처명" className="border rounded-lg px-3 py-2 text-sm" />
      <input aria-label="기본 배송비" type="number" min={0} step={1} value={fee} onChange={e => setFee(e.target.value)} className="border rounded-lg px-3 py-2 text-sm" />
      <button type="button" disabled={busy || !name.trim() || !fee.trim()} onClick={() => void save()} className="border rounded-lg px-3 py-2 text-sm font-bold text-blue-700 disabled:opacity-40">{busy ? '저장 중…' : '배송처 저장'}</button>
    </div>}
    {error && <p role="alert" className="text-xs text-red-600">{error} <button type="button" className="underline" onClick={() => void load()}>다시 불러오기</button></p>}
  </div>
}

'use client'

import OrderEntry from '../OrderEntry'

export default function ConsultationUploadPage() {
  return <main className="min-h-screen bg-gray-50 px-3 py-5"><div className="mx-auto max-w-2xl">
    <a href="/admin/orders" className="mb-4 inline-block text-sm font-bold text-orange-600">← 관리자 주문 내역</a>
    <h1 className="mb-2 text-xl font-black">상담 주문 업로드</h1>
    <p className="mb-4 text-sm text-gray-600">문자나 캡처에서 초안을 만들고, 확인한 주문만 등록하세요.</p>
    <OrderEntry startImport onCreated={() => {}} />
  </div></main>
}

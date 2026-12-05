import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: '개인정보처리방침 | 영진상사 라이브쇼핑',
  description: '영진상사 라이브쇼핑의 개인정보 수집, 이용, 보관, 파기 및 문의 안내입니다.',
}

const PURPOSES = [
  '주문 접수, 결제 확인, 배송 처리',
  '주문/배송/환불 관련 고객 문의 대응',
  '전자상거래 관련 법령에 따른 보관 의무 이행',
  '부정 주문, 서비스 장애, 분쟁 대응',
]

const COLLECTIONS = [
  {
    title: '필수 수집 항목',
    detail: '이름, 연락처, 배송 주소, 주문 정보, 결제 관련 정보가 포함될 수 있습니다.',
  },
  {
    title: '수집 방법',
    detail: '상품 주문서, 장바구니/결제 화면, 고객센터 문의, 주문 기록을 통해 수집됩니다.',
  },
  {
    title: '보유 및 이용 기간',
    detail: '법령상 보관이 필요한 항목은 해당 기간 동안 보관하며, 목적 달성 후에는 지체 없이 파기합니다.',
  },
  {
    title: '파기 방법',
    detail: '전자적 파일은 복구가 어려운 방식으로 삭제하고, 종이 문서는 분쇄 또는 소각합니다.',
  },
]

const CONTACTS = [
  ['개인정보 관리책임자', '최영진'],
  ['고객센터', '032-327-1116'],
  ['운영 주체', '영진상사'],
]

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen-safe bg-gradient-to-b from-orange-50 via-white to-gray-50 text-gray-900">
      <div className="max-w-4xl mx-auto px-4 py-6 md:px-6 md:py-10">
        <div className="rounded-[2rem] border border-orange-100 bg-white shadow-xl shadow-orange-100/50 overflow-hidden">
          <div className="bg-gradient-to-r from-orange-500 via-red-500 to-orange-600 px-6 py-7 md:px-8 md:py-8 text-white">
            <p className="text-xs font-bold uppercase tracking-[0.24em] text-white/80">Policy</p>
            <h1 className="mt-2 text-2xl md:text-3xl font-black">개인정보처리방침</h1>
            <p className="mt-2 text-sm md:text-base text-white/85 leading-relaxed max-w-3xl">
              이 페이지는 고객 주문과 배송, 문의 응대를 위해 어떤 정보를 수집하고 얼마나 보관하는지 한눈에 확인할 수 있도록 정리한 안내문입니다.
            </p>
          </div>

          <div className="grid gap-4 p-4 md:p-6">
            <section className="rounded-2xl border border-orange-100 bg-orange-50 p-5">
              <p className="text-sm font-black text-orange-800">개인정보 처리 목적</p>
              <ul className="mt-3 space-y-2 text-sm leading-relaxed text-orange-900/90">
                {PURPOSES.map(item => (
                  <li key={item}>• {item}</li>
                ))}
              </ul>
            </section>

            <section className="grid gap-3 md:grid-cols-2">
              {COLLECTIONS.map(item => (
                <article key={item.title} className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                  <h2 className="text-sm font-black text-gray-900">{item.title}</h2>
                  <p className="mt-2 text-sm leading-relaxed text-gray-600">{item.detail}</p>
                </article>
              ))}
            </section>

            <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-black text-gray-900">법령에 따른 보관 예시</h2>
              <ul className="mt-4 space-y-2 text-sm leading-relaxed text-gray-700">
                <li>• 계약 또는 청약철회 기록: 5년</li>
                <li>• 대금 결제 및 재화 공급 기록: 5년</li>
                <li>• 소비자 불만 또는 분쟁처리 기록: 3년</li>
              </ul>
              <p className="mt-3 text-xs leading-relaxed text-gray-500">
                위 보관 기간은 전자상거래 관련 법령 기준을 바탕으로 한 일반 안내이며, 실제 적용은 서비스 운영 방식에 따라 조정될 수 있습니다.
              </p>
            </section>

            <section className="rounded-2xl border border-gray-200 bg-gray-50 p-5">
              <h2 className="text-base font-black text-gray-900">문의 및 권리 행사</h2>
              <div className="mt-4 space-y-2">
                {CONTACTS.map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between gap-4 rounded-xl bg-white px-4 py-3 border border-gray-100">
                    <span className="text-sm font-bold text-gray-500">{label}</span>
                    <span className="text-sm font-semibold text-gray-800 text-right">{value}</span>
                  </div>
                ))}
              </div>
              <p className="mt-4 text-xs leading-relaxed text-gray-500">
                고객은 개인정보 열람, 정정, 삭제, 처리정지 요청을 할 수 있으며, 법령에서 정한 예외 사유가 있는 경우 제한될 수 있습니다.
              </p>
            </section>

            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between border-t border-gray-100 pt-2">
              <a
                href="/policy/refund"
                className="inline-flex items-center justify-center rounded-2xl border border-gray-200 bg-white px-4 py-3 text-sm font-bold text-gray-700 hover:border-orange-300 hover:bg-orange-50 transition-colors"
              >
                환불/교환 안내 보기
              </a>
              <a
                href="/policy/terms"
                className="inline-flex items-center justify-center rounded-2xl border border-gray-200 bg-white px-4 py-3 text-sm font-bold text-gray-700 hover:border-orange-300 hover:bg-orange-50 transition-colors"
              >
                이용약관 보기
              </a>
              <a
                href="/"
                className="inline-flex items-center justify-center rounded-2xl bg-gradient-to-r from-orange-500 to-red-500 px-4 py-3 text-sm font-black text-white shadow-lg shadow-orange-200 hover:opacity-95 transition-opacity"
              >
                메인으로 이동
              </a>
            </div>
          </div>
        </div>
      </div>
    </main>
  )
}

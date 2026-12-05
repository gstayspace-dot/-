import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: '이용약관 | 영진상사 라이브쇼핑',
  description: '영진상사 라이브쇼핑 서비스 이용과 주문, 결제, 책임 범위에 관한 기본 약관입니다.',
}

const SECTIONS = [
  {
    title: '서비스 이용',
    detail:
      '고객은 본 사이트에서 상품 정보 확인, 주문, 결제를 진행할 수 있으며, 서비스 운영상 필요한 범위에서 기능이 변경될 수 있습니다.',
  },
  {
    title: '주문 및 결제',
    detail:
      '주문 완료 후에는 주문 내용과 결제 금액을 확인해야 하며, 결제 완료 전에는 주문이 확정되지 않을 수 있습니다.',
  },
  {
    title: '배송 및 교환',
    detail:
      '배송 일정과 교환/반품 기준은 상품별 안내 및 별도 정책 페이지를 우선 적용하며, 관련 법령을 따릅니다.',
  },
  {
    title: '면책 및 책임',
    detail:
      '천재지변, 통신 장애, 외부 결제사 장애 등 불가항력으로 발생한 지연이나 오류는 서비스 제공 범위 내에서 처리됩니다.',
  },
]

const RULES = [
  '타인의 정보를 도용하거나 허위 주문을 하는 행위는 금지됩니다.',
  '상품 정보, 가격, 재고는 운영 상황에 따라 사전 고지 없이 변경될 수 있습니다.',
  '운영자와 고객은 관련 법령과 이 약관이 정한 범위 안에서 권리와 의무를 가집니다.',
]

const CONTACTS = [
  ['고객센터', '032-327-1116'],
  ['운영 주체', '영진상사'],
  ['개인정보 관리책임자', '최영진'],
]

export default function TermsPage() {
  return (
    <main className="min-h-screen-safe bg-gradient-to-b from-orange-50 via-white to-gray-50 text-gray-900">
      <div className="max-w-4xl mx-auto px-4 py-6 md:px-6 md:py-10">
        <div className="rounded-[2rem] border border-orange-100 bg-white shadow-xl shadow-orange-100/50 overflow-hidden">
          <div className="bg-gradient-to-r from-orange-500 via-red-500 to-orange-600 px-6 py-7 md:px-8 md:py-8 text-white">
            <p className="text-xs font-bold uppercase tracking-[0.24em] text-white/80">Policy</p>
            <h1 className="mt-2 text-2xl md:text-3xl font-black">이용약관</h1>
            <p className="mt-2 text-sm md:text-base text-white/85 leading-relaxed max-w-3xl">
              이 페이지는 서비스 이용과 주문, 결제, 책임 범위를 한 번에 확인할 수 있도록 정리한 기본 약관 안내입니다.
            </p>
          </div>

          <div className="grid gap-4 p-4 md:p-6">
            <section className="rounded-2xl border border-orange-100 bg-orange-50 p-5">
              <p className="text-sm font-black text-orange-800">기본 원칙</p>
              <p className="mt-2 text-sm leading-relaxed text-orange-900/90">
                고객은 서비스 이용 시 관련 법령, 공지사항, 상품별 안내, 그리고 본 약관과 정책 페이지에 따라 주문과 결제를 진행합니다.
              </p>
            </section>

            <section className="grid gap-3 md:grid-cols-2">
              {SECTIONS.map(item => (
                <article key={item.title} className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                  <h2 className="text-sm font-black text-gray-900">{item.title}</h2>
                  <p className="mt-2 text-sm leading-relaxed text-gray-600">{item.detail}</p>
                </article>
              ))}
            </section>

            <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-black text-gray-900">이용 시 유의사항</h2>
              <ul className="mt-4 space-y-2 text-sm leading-relaxed text-gray-700">
                {RULES.map(rule => (
                  <li key={rule}>• {rule}</li>
                ))}
              </ul>
            </section>

            <section className="rounded-2xl border border-gray-200 bg-gray-50 p-5">
              <h2 className="text-base font-black text-gray-900">문의</h2>
              <div className="mt-4 space-y-2">
                {CONTACTS.map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between gap-4 rounded-xl bg-white px-4 py-3 border border-gray-100">
                    <span className="text-sm font-bold text-gray-500">{label}</span>
                    <span className="text-sm font-semibold text-gray-800 text-right">{value}</span>
                  </div>
                ))}
              </div>
              <p className="mt-4 text-xs leading-relaxed text-gray-500">
                본 약관은 서비스 운영을 위한 기본 안내이며, 개별 상품 페이지 및 별도 정책 페이지와 함께 적용됩니다.
              </p>
            </section>

            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between border-t border-gray-100 pt-2">
              <a
                href="/policy/privacy"
                className="inline-flex items-center justify-center rounded-2xl border border-gray-200 bg-white px-4 py-3 text-sm font-bold text-gray-700 hover:border-orange-300 hover:bg-orange-50 transition-colors"
              >
                개인정보처리방침 보기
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

import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: '환불/교환 안내 | 영진상사 라이브쇼핑',
  description: '영진상사 라이브쇼핑의 환불, 교환, 반품, 배송 안내입니다.',
}

const REFUND_POINTS = [
  {
    title: '청약철회 가능 기간',
    detail:
      '상품 수령일로부터 7일 이내에는 전자상거래법에 따라 청약철회가 가능합니다. 단, 상품 상태와 예외 사유에 따라 제한될 수 있습니다.',
  },
  {
    title: '교환/반품 조건',
    detail:
      '상품 하자, 오배송, 파손 등의 경우에는 교환 또는 반품이 가능합니다. 고객 과실로 인한 훼손, 사용 흔적이 있는 경우에는 제한될 수 있습니다.',
  },
  {
    title: '반품 불가 예외',
    detail:
      '주문 제작 상품, 개봉 후 재판매가 어려운 상품, 위생상 재판매가 어려운 상품 등은 관련 법령과 상품 특성에 따라 반품이 제한될 수 있습니다.',
  },
  {
    title: '환불 처리',
    detail:
      '반품 상품이 회수되고 검수 완료 후 환불이 진행됩니다. 결제 수단에 따라 환불 반영 시점은 다를 수 있습니다.',
  },
]

const PROCESS_STEPS = [
  '고객센터로 주문번호와 사유를 먼저 알려주세요.',
  '교환/반품 가능 여부를 확인한 뒤 회수 또는 재배송 절차를 안내합니다.',
  '상품 회수 및 검수 완료 후 환불 또는 교환을 처리합니다.',
]

const INFO_ROWS = [
  ['고객센터', '032-327-1116'],
  ['운영 주체', '영진상사'],
  ['개인정보 관리책임자', '최영진'],
]

export default function RefundPolicyPage() {
  return (
    <main className="min-h-screen-safe bg-gradient-to-b from-orange-50 via-white to-gray-50 text-gray-900">
      <div className="max-w-4xl mx-auto px-4 py-6 md:px-6 md:py-10">
        <div className="rounded-[2rem] border border-orange-100 bg-white shadow-xl shadow-orange-100/50 overflow-hidden">
          <div className="bg-gradient-to-r from-orange-500 via-red-500 to-orange-600 px-6 py-7 md:px-8 md:py-8 text-white">
            <p className="text-xs font-bold uppercase tracking-[0.24em] text-white/80">Policy</p>
            <h1 className="mt-2 text-2xl md:text-3xl font-black">환불 / 교환 / 반품 안내</h1>
            <p className="mt-2 text-sm md:text-base text-white/85 leading-relaxed max-w-3xl">
              이 페이지는 고객이 주문 전후에 환불 기준과 진행 절차를 바로 확인할 수 있도록 정리한 안내문입니다.
            </p>
          </div>

          <div className="grid gap-4 p-4 md:p-6">
            <section className="rounded-2xl border border-orange-100 bg-orange-50 p-5">
              <p className="text-sm font-black text-orange-800">핵심 안내</p>
              <p className="mt-2 text-sm leading-relaxed text-orange-900/90">
                상품 수령 후 7일 이내에는 원칙적으로 청약철회가 가능하며, 상품 하자나 오배송은 우선적으로 교환 또는 반품 처리합니다.
                단, 관련 법령과 상품 특성에 따라 예외가 있을 수 있으니 아래 내용을 함께 확인해 주세요.
              </p>
            </section>

            <section className="grid gap-3 md:grid-cols-2">
              {REFUND_POINTS.map(item => (
                <article key={item.title} className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                  <h2 className="text-sm font-black text-gray-900">{item.title}</h2>
                  <p className="mt-2 text-sm leading-relaxed text-gray-600">{item.detail}</p>
                </article>
              ))}
            </section>

            <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-black text-gray-900">진행 절차</h2>
              <ol className="mt-4 space-y-3">
                {PROCESS_STEPS.map((step, index) => (
                  <li key={step} className="flex gap-3 rounded-xl border border-gray-100 bg-gray-50 px-4 py-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-orange-500 text-xs font-black text-white">
                      {index + 1}
                    </span>
                    <p className="text-sm leading-relaxed text-gray-700">{step}</p>
                  </li>
                ))}
              </ol>
            </section>

            <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-black text-gray-900">유의 사항</h2>
              <ul className="mt-4 space-y-2 text-sm leading-relaxed text-gray-700">
                <li>• 상품 개봉 후 가치가 현저히 감소한 경우 반품이 제한될 수 있습니다.</li>
                <li>• 고객 과실로 인한 파손, 오염, 분실은 환불 대상에서 제외될 수 있습니다.</li>
                <li>• 배송비 부담은 사유에 따라 달라질 수 있으며, 오배송/하자 상품은 판매자가 부담합니다.</li>
                <li>• 환불 완료 시점은 결제 수단과 카드사/은행 처리 일정에 따라 달라질 수 있습니다.</li>
              </ul>
            </section>

            <section className="rounded-2xl border border-gray-200 bg-gray-50 p-5">
              <h2 className="text-base font-black text-gray-900">문의 안내</h2>
              <div className="mt-4 space-y-2">
                {INFO_ROWS.map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between gap-4 rounded-xl bg-white px-4 py-3 border border-gray-100">
                    <span className="text-sm font-bold text-gray-500">{label}</span>
                    <span className="text-sm font-semibold text-gray-800 text-right">{value}</span>
                  </div>
                ))}
              </div>
              <p className="mt-4 text-xs leading-relaxed text-gray-500">
                본 안내는 현재 쇼핑몰 운영 기준에 맞춘 기본 정책이며, 개별 상품 안내와 법령이 우선 적용됩니다.
              </p>
              <p className="mt-2 text-[11px] text-gray-500">
                <a href="/policy/privacy" className="font-bold text-gray-700 hover:text-orange-600 transition-colors">개인정보처리방침</a>
                &nbsp;도 함께 확인하실 수 있습니다.
              </p>
            </section>

            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between border-t border-gray-100 pt-2">
              <a
                href="/cart"
                className="inline-flex items-center justify-center rounded-2xl border border-gray-200 bg-white px-4 py-3 text-sm font-bold text-gray-700 hover:border-orange-300 hover:bg-orange-50 transition-colors"
              >
                장바구니로 돌아가기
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

'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'

type ChecklistItem = {
  title: string
  detail: string
  status: 'done' | 'next' | 'todo'
}

const CONTRACT_CHECKLIST: ChecklistItem[] = [
  {
    title: '사업자/상점 정보 정리',
    detail: '상호명, 대표자명, 사업자등록번호, 사업장주소, 통신판매업신고번호, 유선전화번호를 홈페이지와 심사 자료에 일치하게 넣습니다.',
    status: 'done',
  },
  {
    title: '판매 중인 상품 노출',
    detail: '실제로 판매 가능한 상품만 올리고, 가격과 재고가 보이게 유지합니다. 품절 상태나 0원 상품은 심사에 불리합니다.',
    status: 'done',
  },
  {
    title: '환불/교환/이용약관 페이지',
    detail: '교환, 반품, 환불, 배송, 개인정보 처리방침, 이용약관이 고객이 바로 확인 가능한 위치에 있어야 합니다. 정책 페이지 연결을 완료했습니다.',
    status: 'done',
  },
  {
    title: '결제경로 PPT',
    detail: '메인 페이지 → 상품 선택 → 결제 → 결제창 확인 흐름을 캡처해서 PPT로 제출해야 합니다.',
    status: 'next',
  },
  {
    title: '테스트 계정 준비',
    detail: '비회원 구매가 막혀 있다면 심사관이 확인할 수 있도록 테스트 계정이나 우회 경로를 준비합니다.',
    status: 'todo',
  },
]

const DEV_CHECKLIST: ChecklistItem[] = [
  {
    title: '결제 방식 선택',
    detail: '주문서형 결제위젯을 쓸지, 결제창형을 쓸지 먼저 확정합니다. 현재 구조상 주문서에서 결제로 넘어가는 흐름이 맞습니다.',
    status: 'next',
  },
  {
    title: '환경변수 준비',
    detail: '테스트/라이브 클라이언트 키, 시크릿 키, 상점 아이디(MID), 웹훅 URL을 분리해서 관리합니다.',
    status: 'todo',
  },
  {
    title: '주문 생성과 금액 검증',
    detail: '클라이언트 결제 요청 전 주문을 저장하고, 성공 리다이렉트 후 서버에서 amount와 orderId를 다시 검증합니다.',
    status: 'todo',
  },
  {
    title: '승인 API 연결',
    detail: '성공 URL에서 받은 paymentKey로 서버가 승인 요청을 보내도록 붙입니다.',
    status: 'todo',
  },
  {
    title: '웹훅 수신 엔드포인트',
    detail: '결제 상태 변경을 안정적으로 받기 위해 웹훅 라우트를 만들고, 200 응답과 중복 처리 방지를 구현합니다.',
    status: 'todo',
  },
]

const PROJECT_STATUS: ChecklistItem[] = [
  {
    title: '장바구니/주문서 화면',
    detail: '이미 `/cart`에서 주문서 작성 흐름이 있고, 이름/전화번호/주소 수집 UI도 준비되어 있습니다.',
    status: 'done',
  },
  {
    title: '주문 저장',
    detail: '현재는 Supabase `orders` / `order_items`에 주문을 저장하고, 주문 알림 API도 연결돼 있습니다.',
    status: 'done',
  },
  {
    title: '토스 결제 위젯',
    detail: '아직 실제 토스 SDK 호출과 승인/웹훅 처리는 붙어 있지 않습니다.',
    status: 'next',
  },
  {
    title: '주문 완료 화면',
    detail: '현재는 계좌이체 안내 완료 화면이 있어서, 토스 승인 성공 시 이 흐름을 대체하거나 분기해야 합니다.',
    status: 'todo',
  },
]

const CAPTURE_FLOW = [
  {
    step: '1',
    title: '메인 페이지',
    detail: '첫 화면에서 상호명, 상품 노출, 라이브 배너, 주문 진입 버튼이 보이도록 캡처합니다.',
  },
  {
    step: '2',
    title: '상품 상세',
    detail: '가격, 할인율, 재고, 상품 설명, 사업자/문의 정보가 노출되는 화면을 캡처합니다.',
  },
  {
    step: '3',
    title: '장바구니/주문서',
    detail: '상품 수량 조정, 배송비, 총 결제금액, 개인정보 수집 동의가 보이는 상태를 캡처합니다.',
  },
  {
    step: '4',
    title: '결제 수단 선택',
    detail: '계좌이체 또는 토스 결제 버튼이 보이고, 결제 수단이 한눈에 구분되는 화면을 캡처합니다.',
  },
  {
    step: '5',
    title: '결제창/확인 화면',
    detail: '토스 결제창이 뜬 상태 또는 성공/실패 리다이렉트 화면을 캡처합니다.',
  },
]

const PPT_OUTLINE = [
  '표지: 상점명 / 심사용 결제경로 / 작성일',
  '서비스 소개: 어떤 상품을 판매하는지 1장 요약',
  '캡처 1: 메인 페이지',
  '캡처 2: 상품 상세',
  '캡처 3: 주문서',
  '캡처 4: 결제 수단 선택',
  '캡처 5: 결제창 또는 성공/실패 화면',
  '마지막 장: 테스트 계정, 연락처, 비고',
]

function statusBadge(status: ChecklistItem['status']) {
  switch (status) {
    case 'done':
      return 'bg-green-100 text-green-700 border-green-200'
    case 'next':
      return 'bg-orange-100 text-orange-700 border-orange-200'
    default:
      return 'bg-gray-100 text-gray-600 border-gray-200'
  }
}

export default function AdminTossPrepPage() {
  const router = useRouter()
  const [isAllowed, setIsAllowed] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    fetch('/api/admin/me')
      .then(res => res.json())
      .then(data => {
        if (!active) return
        setIsAllowed(Boolean(data?.role))
      })
      .catch(() => {
        if (!active) return
        setIsAllowed(false)
      })
      .finally(() => {
        if (!active) return
        setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!loading && !isAllowed) {
      router.replace('/admin/login?from=/admin/toss')
    }
  }, [isAllowed, loading, router])

  const progress = useMemo(() => {
    const done = [...CONTRACT_CHECKLIST, ...DEV_CHECKLIST, ...PROJECT_STATUS].filter(item => item.status === 'done').length
    const total = CONTRACT_CHECKLIST.length + DEV_CHECKLIST.length + PROJECT_STATUS.length
    return { done, total, pct: Math.round((done / total) * 100) }
  }, [])

  if (loading) {
    return (
      <div className="min-h-screen-safe bg-gray-50 flex items-center justify-center">
        <div className="w-10 h-10 rounded-full border-4 border-orange-200 border-t-orange-500 animate-spin" />
      </div>
    )
  }

  if (!isAllowed) {
    return null
  }

  return (
    <div className="min-h-screen-safe bg-gradient-to-b from-orange-50 via-white to-gray-50 text-gray-900">
      <div className="max-w-6xl mx-auto px-4 py-6 md:px-6 md:py-8">
        <div className="rounded-[2rem] border border-orange-100 bg-white shadow-xl shadow-orange-100/60 overflow-hidden">
          <div className="bg-gradient-to-r from-orange-500 via-red-500 to-orange-600 px-6 py-6 md:px-8 md:py-7 text-white">
            <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.24em] text-white/80">Toss Payments Prep</p>
                <h1 className="text-2xl md:text-3xl font-black mt-2">토스 결제 연동 준비 체크리스트</h1>
                <p className="mt-2 text-sm md:text-base text-white/85 max-w-3xl">
                  이 페이지는 현재 쇼핑몰 구조를 기준으로, 심사 준비와 개발 준비를 순서대로 정리한 내부 작업판입니다.
                </p>
              </div>
              <div className="rounded-2xl bg-white/15 backdrop-blur px-4 py-3 border border-white/20 w-full md:w-auto">
                <p className="text-[11px] font-bold text-white/75">전체 진행률</p>
                <p className="text-2xl font-black">{progress.pct}%</p>
                <p className="text-xs text-white/75">{progress.done}/{progress.total} 완료</p>
              </div>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr] p-4 md:p-6">
            <section className="space-y-4">
              <div className="grid gap-4 md:grid-cols-3">
                <button
                  onClick={() => router.push('/cart')}
                  className="rounded-2xl border border-gray-200 bg-gray-50 p-4 text-left hover:border-orange-300 hover:bg-orange-50 transition-colors"
                >
                  <p className="text-xs font-bold text-gray-500">현재 주문 흐름</p>
                  <p className="mt-1 text-sm font-black text-gray-900">장바구니 보기</p>
                </button>
                <button
                  onClick={() => router.push('/admin/products')}
                  className="rounded-2xl border border-gray-200 bg-gray-50 p-4 text-left hover:border-orange-300 hover:bg-orange-50 transition-colors"
                >
                  <p className="text-xs font-bold text-gray-500">상품 관리</p>
                  <p className="mt-1 text-sm font-black text-gray-900">심사용 상품 확인</p>
                </button>
                <button
                  onClick={() => router.push('/admin/orders')}
                  className="rounded-2xl border border-gray-200 bg-gray-50 p-4 text-left hover:border-orange-300 hover:bg-orange-50 transition-colors"
                >
                  <p className="text-xs font-bold text-gray-500">주문 관리</p>
                  <p className="mt-1 text-sm font-black text-gray-900">결제 상태 확인</p>
                </button>
              </div>

              <ChecklistSection title="1. 계약 / 심사 준비" items={CONTRACT_CHECKLIST} />
              <ChecklistSection title="2. 개발 준비" items={DEV_CHECKLIST} />

              <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-base font-black text-gray-900">3. 심사 캡처 순서</h2>
                  <span className="text-xs font-bold text-gray-400">{CAPTURE_FLOW.length} steps</span>
                </div>
                <div className="mt-4 space-y-3">
                  {CAPTURE_FLOW.map(item => (
                    <article key={item.step} className="rounded-2xl border border-gray-100 bg-gray-50 p-4">
                      <div className="flex items-start gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-orange-500 text-white text-xs font-black">
                          {item.step}
                        </span>
                        <div>
                          <p className="text-sm font-black text-gray-900">{item.title}</p>
                          <p className="mt-1 text-sm leading-relaxed text-gray-600">{item.detail}</p>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>

              <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-base font-black text-gray-900">4. PPT 구성</h2>
                  <span className="text-xs font-bold text-gray-400">권장 구조</span>
                </div>
                <ul className="mt-4 space-y-2 text-sm text-gray-700">
                  {PPT_OUTLINE.map(line => (
                    <li key={line} className="rounded-xl border border-gray-100 bg-gray-50 px-4 py-3">
                      {line}
                    </li>
                  ))}
                </ul>
              </section>
            </section>

            <aside className="space-y-4">
              <ChecklistSection title="3. 현재 프로젝트 상태" items={PROJECT_STATUS} compact />

              <div className="rounded-2xl border border-gray-200 bg-gray-50 p-5">
                <p className="text-sm font-black text-gray-900">다음에 바로 할 일</p>
                <ol className="mt-3 space-y-2 text-sm text-gray-700">
                  <li className="flex gap-2">
                    <span className="font-black text-orange-500">1.</span>
                    환불/교환/개인정보 정책 페이지를 먼저 정리합니다.
                  </li>
                  <li className="flex gap-2">
                    <span className="font-black text-orange-500">2.</span>
                    `successUrl`, `failUrl`, 웹훅 URL, 시크릿 키를 환경변수로 분리합니다.
                  </li>
                  <li className="flex gap-2">
                    <span className="font-black text-orange-500">3.</span>
                    토스 SDK를 장바구니 주문서에 붙이고 서버 승인 API를 연결합니다.
                  </li>
                </ol>
              </div>

              <div className="rounded-2xl border border-orange-200 bg-orange-50 p-5">
                <p className="text-sm font-black text-orange-800">현재 구조에서의 핵심 포인트</p>
                <ul className="mt-3 space-y-2 text-sm text-orange-900/90">
                  <li>• 주문 생성은 이미 Supabase `orders` / `order_items` 기준으로 동작합니다.</li>
                  <li>• 카드결제는 아직 토스가 아니라 수동 안내 방식입니다.</li>
                  <li>• 결제 완료 이후 상태 동기화용 웹훅은 아직 없습니다.</li>
                </ul>
              </div>
            </aside>
          </div>
        </div>
      </div>
    </div>
  )
}

function ChecklistSection({
  title,
  items,
  compact = false,
}: {
  title: string
  items: ChecklistItem[]
  compact?: boolean
}) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-black text-gray-900">{title}</h2>
        <span className="text-xs font-bold text-gray-400">{items.length} items</span>
      </div>
      <div className={`mt-4 grid gap-3 ${compact ? 'grid-cols-1' : 'grid-cols-1 xl:grid-cols-2'}`}>
        {items.map(item => (
          <article key={item.title} className="rounded-2xl border border-gray-100 bg-gray-50 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-black text-gray-900">{item.title}</p>
                <p className="mt-1 text-sm leading-relaxed text-gray-600">{item.detail}</p>
              </div>
              <span className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-black uppercase tracking-wide ${statusBadge(item.status)}`}>
                {item.status === 'done' ? 'done' : item.status === 'next' ? 'next' : 'todo'}
              </span>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}

# 영상 마케팅 추적 모듈 — 구현·운영 반영 기록

2026-11-13, Asia/Seoul. 사용자 승인 후 내부 추적·관리자 통계를 운영에 반영했습니다.

## 현재 상태

- 구현 대상은 .production-deploy/입니다. 루트 app/lib를 운영 폴더로 덮어쓰지 않았습니다.
- 운영 DB에 추적 전용 테이블 7개와 관련 함수·RLS를 적용했습니다. 기존 주문·상품 테이블 구조와 기존 행은 변경하지 않았습니다. DNS·로드밸런서 연결도 변경하지 않았습니다.
- 최종 운영 리비전: yeongjinsangsa-00158-tcv, 지정 Cloud Run 서비스에 트래픽 100%. 실제 리빙라방.com에서 검증했습니다.
- 기존 파일 삭제, 상품 디자인/CSS 변경, 주문 금액·재고·결제 승인 조건·문자·현금영수증 규칙 변경은 없습니다.
- 운영 설정: MARKETING_ENABLED=true, MARKETING_EXTERNAL_ENABLED=false. 별도 서명키는 Secret Manager에만 보관하고 기존 서비스 계정에 이 키의 읽기 권한만 부여했습니다.
- GA4·TikTok 외부 전송, Pixel, 고객 외부 전송 선택 UI는 비활성화했습니다. 내부 익명 추적과 관리자 통계는 작동합니다.
- 사용자가 테스트 계정은 추후 설정하기로 했으므로 GA4/TikTok의 실제 수신 및 광고 관리자 화면 검증은 이번 결과에 포함하지 않습니다.

## 동작과 집계 기준

1. /admin/marketing에서 틱톡·유튜브 영상 주소를 붙여넣고 영상 이름은 선택 입력합니다. 기본 도착 화면은 전체 상품이며, 상품 이름 검색으로 특정 상품 상세를 지정할 수 있습니다. 무작위 /s/<code> 링크를 만들고 302 이동합니다. 수정·활성/중지 전환에도 코드와 과거 통계는 보존합니다.
2. /s/profile은 이전 영상 귀속을 초기화하고 '영상 미확인' 세션으로 이동합니다. 존재하지 않거나 중지된 링크도 미확인으로 처리합니다. 일반 직접 방문은 유효한 기존 세션을 유지하며, 세션이 만료되면 서명된 30일 영상 유입 기록에서 새 세션으로 복원합니다. 유효한 유입 기록이 없으면 미확인입니다.
3. 영상 귀속은 서명된 HttpOnly 쿠키로 유지합니다. 30분 세션, 30일 익명 브라우저 식별 쿠키, 마지막 영상 링크 클릭부터 고정 30일인 영상 유입 쿠키, 180일 외부 전송 선택 쿠키를 사용합니다. 세션은 고정 만료이며 브라우저 ID는 방문 시 갱신됩니다. 단순 재방문은 영상 유입 만료를 연장하지 않습니다. 새 영상 클릭은 마지막 영상으로 바꾸며 공통 프로필·잘못된 링크는 미확인으로 초기화합니다. 쿠키 삭제·다른 기기·다른 브라우저에는 연결하지 않습니다. 방문자는 실제 사람 수와 다릅니다.
4. 방문과 주문서 진입은 세션별 1회, 장바구니 담기는 저장에 성공한 동작별 1회입니다. 이벤트 UUID와 DB 고유 제약으로 재전송을 중복 저장하지 않습니다. 요청 크기·항목·수량을 제한합니다.
5. 주문 생성 전에 서버가 주문 ID를 예약하여 세션에 귀속합니다. 고객이 임의의 기존 주문 ID를 연결할 수 없습니다. 예약은 기존 orders 테이블과 분리되어 있으며 주문이나 재고를 생성·변경하지 않습니다. 실제 주문 생성에는 이 ID만 추가합니다. 추적 준비 실패 시 원래 주문 생성 방식을 사용합니다.
6. 구매는 Toss DONE 응답의 주문·키·금액 일치, 검증된 PayApp 완료 콜백, 서명된 관리자 세션의 계좌입금 확인 경로에서만 생성합니다. 브라우저 purchase 이벤트는 받지 않습니다.
7. 구매 원장은 서버 확인 시각과 금액을 가진 주문에 한정하며, 마이그레이션 이전 주문은 자동 소급하지 않습니다. 주문당 구매 원장 1개입니다. 입금대기·결제대기·실패·미확인 주문은 포함하지 않습니다.
8. 관리자 매출은 배송비를 포함한 서버 결제 금액입니다. 조회 기간은 한국 시간으로 선택하고 구매는 payment_confirmed_at 기준입니다. 전체 취소는 매출 제외, 부분 환불은 확인 필요로 분리하며 확정 순매출로 추정하지 않습니다. 삭제된 주문도 집계에서 제외합니다.
9. GA4에는 상품 합계를 value, 배송비 차액을 shipping, 확인된 전체 결제 금액을 paid_total로 보냅니다. TikTok Purchase value는 확인된 전체 결제 금액입니다. 상품 내역은 DB의 ID·수량·단가만 사용합니다. 내역이 없는 확인 주문은 unitemized_order 항목으로 표시합니다.

## 개인정보 및 접근 제어

- 분석 데이터에는 이름, 전화번호, 이메일, 주소, 배송 요청, 고객 자유 입력, 결제키, 결제 복귀 토큰, 원본 URL 쿼리·리퍼러를 포함하지 않습니다.
- 상품 항목도 허용 목록으로 다시 구성합니다. 공개 영상명은 관리 화면에서만 사용하고 외부 분석에는 무작위 영상 코드를 보냅니다.
- 새 테이블은 RLS 활성화 및 anon/authenticated 권한 회수, 새 RPC는 PUBLIC 실행 권한 회수를 적용합니다. 서버 service_role로만 접근합니다.
- 관리자 API는 기존의 서명된 관리자 세션을 검증합니다. 기존 정적 역할 쿠키만으로는 통계를 읽거나 링크를 만들 수 없습니다. 변경 요청은 Origin도 확인합니다.
- 외부 전송은 고객 허용 이후의 이벤트만 대상으로 합니다. 거부/철회 시 대기 중인 해당 익명 브라우저 이벤트와 기존 예약의 외부 전송 허용을 해제합니다. 이미 전송됐거나 전송 중인 요청을 되돌리지는 못합니다.
- TikTok Pixel은 쇼핑 화면에서 허용한 경우에만, 부모 문서 접근이 차단된 sandbox iframe 안에서 로드합니다. iframe과 SDK 요청에 리퍼러를 전달하지 않으며 identify/page 호출을 하지 않습니다. 구매는 서버만 전송합니다. Pixel 통신 자체에는 브라우저 네트워크·기기 정보가 포함될 수 있음을 고객 안내에 명시했습니다.
- TikTok Events Manager의 Automatic Advanced Matching은 연결 시 비활성화해야 합니다. 실제 계정 설정 확인은 아직 수행하지 않았습니다.

## 외부 전송과 장애 복구

- GA4는 서버 Measurement Protocol, TikTok은 Pixel + 서버 Events API입니다. 브라우저·서버 TikTok 퍼널 이벤트의 이름과 event_id를 일치시킵니다. GA4 구매는 고정 transaction_id, TikTok 구매는 고정 event_id를 씁니다.
- 초기 방문 수집은 화면·주문 처리를 막지 않는 비동기 요청(최대 6초)입니다. 주문 ID 예약은 초기화 대기 1.5초 + 예약 요청 1.5초 안에서 원래 방식으로 복귀합니다.
- 서버 DB 트랜잭션 안에서 구매 원장과 외부 전송 대기열을 함께 생성합니다. 한 이벤트·한 수신처당 대기열 1개입니다.
- /api/marketing/dispatch POST는 별도 Bearer 비밀키 또는 서명된 관리자 세션 + 동일 Origin이 있어야 실행됩니다. 관리자 화면의 '대기 이벤트 전송'에서도 실행할 수 있습니다.
- 한 번에 최대 20건, 2분 작업 잠금, 지수형 재시도, 최대 10회 시도입니다. 잠금이 만료되면 다른 작업자가 이어받습니다. 설정이 없는 수신처는 시도 횟수를 소모하지 않고 대기시킵니다.
- 자동 주기 전송을 운영하려면 이 API를 호출할 Scheduler 등을 별도로 구성해야 합니다. 이번 작업에서는 자동화/클라우드 작업을 만들지 않았습니다.
- 추적 DB 요청은 1.5초 제한을 두고 결제 응답에 오류를 전파하지 않습니다. 최초 구매 원장 쓰기 자체가 실패하면 외부 전송 대기열도 없으므로, 로그의 익명 reference로 조사하고 재확인이 필요합니다. PayApp은 정상 검증 콜백 재수신, 은행은 관리자의 동일 결제완료 재확인, Toss는 결제사 상태 재조회 후 반복 확인으로 누락을 복구합니다. 서버 결제 변경과 분석 기록 사이의 전체 장애를 자동으로 완전 복구하는 별도 상시 대사는 이번 범위에 없습니다.
- 이미 외부로 전송된 구매의 환불 이벤트 자동 동기화는 구현 범위에 포함하지 않았습니다. 내부 관리 화면의 취소 제외 매출과 외부 도구의 원구매 수치는 환불 발생 후 다를 수 있습니다.
- 네트워크 응답을 잃은 재시도까지 포함해 모든 외부 일반 이벤트를 정확히 한 번만 수신시킨다고 보장할 수는 없습니다. 내부 원장·대기열은 고유 제약으로 방지하고 구매는 플랫폼의 거래/이벤트 ID 중복 방지도 사용합니다.

## 설정 — 값은 코드/채팅에 넣지 않음

| 이름 | 용도 |
| --- | --- |
| MARKETING_ENABLED | 명시적으로 true일 때만 내부 추적 활성화 |
| MARKETING_EXTERNAL_ENABLED | true일 때만 외부 연동 허용. 현재 운영값 false |
| MARKETING_SIGNING_SECRET | 별도 무작위 서버 서명키, 32자 이상 |
| NEXT_PUBLIC_SUPABASE_URL | 기존 앱과 같은 환경의 DB URL. 테스트에서는 반드시 로컬 주소 |
| SUPABASE_SERVICE_ROLE_KEY | 서버 전용 DB 키, 기존 Secret Manager 참조 사용 가능 |
| GA4_MEASUREMENT_ID | 테스트 또는 운영 GA4 측정 ID |
| GA4_API_SECRET | 서버 Measurement Protocol 비밀값 |
| TIKTOK_PIXEL_ID | 테스트 또는 운영 Pixel ID |
| TIKTOK_ACCESS_TOKEN | 서버 Events API 비밀값 |
| MARKETING_DISPATCH_SECRET | 주기 전송 작업용 별도 무작위 키, 32자 이상 |
| MARKETING_PUBLIC_ORIGIN | 운영에서는 https://xn--oi2bm5bw2c73c.com 권장 |

비밀키에는 NEXT_PUBLIC_ 접두사를 붙이지 않습니다. GA4에서 video_code 맞춤 측정기준과 paid_total 맞춤 측정항목을 등록하면 해당 값을 외부 보고서에서 사용할 수 있습니다. 실제 계정으로 DebugView/검증 응답 및 TikTok 테스트 이벤트를 확인해야 수신 검증 완료로 판정합니다.

## 파일 범위

- 수정: app/layout.tsx, lib/cart-store.ts, app/cart/page.tsx, app/api/toss/confirm/route.ts, app/api/payapp/feedback/route.ts, app/api/admin/orders/status/route.ts, app/admin/products/page.tsx, app/policy/privacy/page.tsx
- 신규: lib/marketing/{shared,client,server,delivery,toss-evidence}.ts
- 신규: app/components/MarketingTracker.tsx, app/s/[code]/route.ts, app/s/profile/route.ts, app/marketing/pixel/route.ts
- 신규: app/api/marketing/{events,checkout,dispatch}/route.ts, app/api/admin/marketing/route.ts, app/admin/marketing/page.tsx
- 신규: supabase/migrations/20261113_marketing_tracking.sql, scripts/marketing-test-runtime.cjs, scripts/test-marketing.cjs, scripts/verify-marketing-ui.cjs, scripts/run-marketing-ui.cjs
- 기존 회귀 테스트 두 파일은 신규 마케팅 훅 import를 해석하도록 테스트용 무동작 의존성만 추가했습니다. 마케팅 활성화 검증은 별도의 실제 DB 통합 테스트에서 수행합니다.

## 테스트 환경과 재현

운영 DB 대신 PGlite 0.5.16의 실제 PostgreSQL 엔진과 제한된 로컬 PostgREST 어댑터를 사용합니다. 기존 테이블은 필요한 필드만 fixture로 만들고 새 SQL 전체를 적용합니다. 전체 Supabase 플랫폼·운영 RLS 정책을 복제한 환경은 아닙니다.

저장소 루트에서 테스트 전용 의존성 설치:

    npm install --prefix tmp/marketing-test-runtime --cache tmp/marketing-npm-cache --no-save --ignore-scripts @electric-sql/pglite@0.5.16

DB·API 통합 검증:

    node .production-deploy/scripts/test-marketing.cjs

브라우저 검증(로컬 3087·4547 포트 사용):

    node .production-deploy/scripts/run-marketing-ui.cjs

브라우저 실행기는 가짜 테스트 환경변수만 가진 Next.js와 메모리 DB를 열고, 종료 시 자신이 띄운 프로세스를 정리합니다. 외부 브라우저 트래픽을 차단하고 TikTok SDK는 테스트 응답으로 대체합니다. 테스트 주문은 오직 메모리 DB에 생성하며 문자 요청은 테스트 응답으로 대체합니다. 실제 결제사 승인 요청은 하지 않습니다.

## 검증 결과

최종 결과와 화면은 저장소 루트 outputs/marketing-test/에 기록합니다.

- 통합 검증 72개, 브라우저 검증 29개, 기존 회귀 테스트 7종 통과. 브라우저는 테스트 SDK 응답을 사용했으며 외부 계정 수신 결과가 아닙니다.
- core-result.log: DB 권한/RPC, 서명·변조·공통 링크, 방문/장바구니/주문서 중복, 세 결제 경로, 취소/부분 환불, 과거 주문 제외, 외부 요청 허용 목록, 전송 재시도/잠금, 장애 격리 검증
- browser-result.log: 모바일/PC 상품·장바구니·주문서, 로컬 주문 귀속/입금 확인, 관리자 등록·표시, Pixel 모의 전송 ID·리퍼러·부모 접근 차단 검증
- admin-1440.png, admin-390.png, product-390.png, checkout-390.png 등: 검증 화면
- 기존 상품 목록/분류/1,000건 초과 주문/주문 수정·충돌 복구/로그인/뒤로가기 상태, PayApp, 현금영수증 회귀 테스트 수행
- 운영 빌드와 타입 검사 수행. 기존 소스의 img/ref 관련 lint 경고는 별도로 남아 있습니다.

## 운영 반영 결과

- 운영 DB: 추적 전용 테이블 7개 전체 RLS 활성화, anon/authenticated 직접 조회 차단, 익명 RPC 실행 차단을 SQL과 실제 REST 응답(401)으로 검증했습니다.
- 기존 주문 수는 적용 전후 1,399건, 관리자 활성 주문은 1,362건입니다. 검증 과정에서 주문 생성/수정·결제 요청·문자 발송을 하지 않았습니다.
- 공개 상품 271개와 표본 상품 ID·가격은 배포 전후 동일합니다. 검색 3개 결과, 상품 상세, 뒤로가기 검색 조건, 제품군 필터를 실제 도메인에서 확인했습니다.
- 기존 장바구니의 상품·수량·금액을 유지했습니다. 주문서 진입, 계좌이체·카드 선택 표시, 현금영수증 선택 표시까지 확인하고 제출하지 않았습니다.
- 보관된 DPAPI 계정으로 실제 도메인 관리자 로그인을 검증했습니다. 비밀번호는 출력하거나 소스·배포 파일에 저장하지 않았습니다.
- 관리자 영상 마케팅 화면에서 '영상 미확인' 방문 및 주문서 진입 기록을 확인했습니다. 구매·매출 0, 외부 전송 대기열 0으로 확인했습니다. 임시 영상이나 테스트 주문은 운영에 등록하지 않았습니다.
- 기존 결제·문자·DB 환경설정은 이전 리비전과 동일합니다. 신규 설정은 MARKETING_ 항목 4개만 추가했습니다.
- 비활성 Pixel의 204 응답에 본문을 넣던 오류를 배포 후 발견하여 null 본문으로 수정한 뒤 최종 리비전에 재배포하고 회귀 검증했습니다. 최종 실제 경로는 204이며 최종 리비전의 오류 로그 조회는 0건입니다.
- 배포 스크립트: 루트 deploy-living.ps1 -EnableMarketing. 대상 연결 검증을 유지하고 외부 전송을 false로 고정합니다.
- 상세 검증 파일과 화면: 저장소 루트 outputs/marketing-production/의 runtime.json, pre-deploy-api.json, post-deploy-api.json, deploy-final.log, admin-final.png, admin-mobile.png, db-rls-verification.png.

## 추후 별도 설정할 사항

1. GA4·TikTok 테스트 계정의 실제 수신을 확인한 뒤 외부 Secret·계정 설정 및 MARKETING_EXTERNAL_ENABLED=true 전환을 별도로 진행합니다. 현재는 키가 있어도 이 스위치가 false이면 전송하지 않습니다.
2. 외부 자동 전송 Scheduler는 구성하지 않았습니다. 외부 연동을 요청할 때 주기 전송 및 분석 데이터 보관·정리 정책을 함께 확정합니다.
3. 후속 배포도 지정 프로젝트·서비스·리전과 DNS 연결 검증을 유지하는 루트 deploy-living.ps1을 사용하고 실제 도메인에서 확인합니다. -EnableMarketing은 이번 내부 추적 전용 모드이므로 외부 연동 활성화 시에는 배포 모드도 함께 검토합니다.
4. 문제가 있으면 우선 MARKETING_ENABLED=false로 끕니다. 기존 주문·상품 테이블을 되돌리거나 분석 데이터를 삭제할 필요 없이 추적 연결을 비활성화할 수 있습니다.

## 2026-11-13 영상 등록 간편화 및 30일 재방문 추적 후속 반영

- 사용자 후속 승인 후 분석 메타데이터 마이그레이션과 운영 배포 완료: yeongjinsangsa-00158-tcv, 100% 트래픽.
- 틱톡·유튜브 주소만 등록, 전체 상품 기본 도착, 상품 이름 검색으로 개별 상세 선택, 기존 링크·통계를 보존하는 수정 기능.
- 마지막 영상 링크 클릭부터 고정 30일 동안 같은 브라우저 재방문에서 생성한 모든 상품 주문을 귀속. 실제 서버 결제 확인만 구매 집계. 공통 프로필은 기존 요구대로 영상 미확인으로 초기화.
- 익명 서명 HttpOnly/Secure/SameSite=Lax 유입 쿠키. 재방문은 기간을 연장하지 않으며 방문 세션은 계속 30분. 다른 기기·브라우저·쿠키 삭제에는 연결하지 않음.
- 분석 영상 테이블의 video_url 및 선택 product_id만 변경. 기존 주문·결제 테이블과 로직 변경 없음.
- 통합 검사 106개, 기존 회귀 7종, 최종 빌드 통과. 운영 결제 실거래 검증은 하지 않음.
- 실제 도메인 관리자 인증 세션에서 간편화·상품 검색/선택·통계 표시 확인. 쇼핑몰 검색, 상품 상세, 뒤로가기, 기존 장바구니 1종/1개/209000원 보존, 주문서·계좌/카드·영수증 선택 표시 확인. 주문 제출·결제 요청·문자 발송 없음.
- 배포 전후 공개 상품 275개와 표본 가격 동일, 주문 1399건 유지. 환경변수·Secret 참조 변경 없음, 외부 전송 false. 새 리비전 ERROR 로그 조회 0건.
- 증거: ../outputs/marketing-storewide/admin-production.png, db-production-verified.png, production-runtime.json, pre-deploy-api.json, post-deploy-api.json, deploy-production.log, returning-core-result.log, returning-build.log.

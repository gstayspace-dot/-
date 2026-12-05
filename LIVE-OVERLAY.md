# 홈페이지–OBS 실시간 상품 연동

현재 상태: 사용자 승인 후 운영 DB 상태 테이블 적용 및 운영 배포 완료. 최종 리비전 yeongjinsangsa-00161-hxf, 실제 도메인 검증 완료. 관리자 로그인 후 제어 UI의 직접 검증과 실제 OBS 앱 검증은 아래 제한 사항을 참고한다.

## 코드베이스 조사와 최소 변경 설계

| 조사 항목 | 확인 결과 |
| --- | --- |
| 운영 소스 | `.production-deploy/`; 루트 `app/lib`와 별개 |
| 기술 | Next.js 14.2.35 App Router, React 18, TypeScript, Supabase PostgreSQL |
| 관리자 | `/admin/login`, `/api/admin/login`; 미들웨어의 역할 쿠키 및 기존 `living_receipt_admin` HMAC 서명 쿠키. 새 제어 API는 두 쿠키가 일치하고 서명이 유효해야 허용 |
| 상품 | 기존 `products` 테이블의 `id`, `name`, `original_price`, `live_price`, `quantity`, `image_url`, `specs`, `is_live` |
| 노출 여부 | `specs`의 PRODUCT_VISIBLE 마커와 PRODUCT_META_REGISTRY 상품 메타데이터. 기존 파서/매핑 재사용 |
| 이미지 | base64 data URI, 내부 경로, 외부 이미지 URL을 기존 `/api/products/{id}/image`가 처리. 오버레이는 이 동일 출처 API 사용 |
| 기존 목록 | `/api/products`의 페이지 조회 및 `/api/live`의 홈페이지 라이브 목록. 기존 목록 API는 장애 때 fallback 상품을 반환할 수 있어 방송 전용 API는 실패 시 503 처리 |
| 기존 기능과 차이 | `is_live`는 여러 홈페이지 상품의 그룹 상태. 단일 OBS 선택 상품 및 숨김 상태 저장소가 아니므로 수정하지 않음 |
| 새 상태 | `live_overlay_state`의 단일 행에 상품 ID·표시 여부·revision만 저장. 상품/가격/이미지 테이블 복제 없음. 프로세스 재시작과 여러 Cloud Run 인스턴스에서 공유 |
| 전송 | 별도 WebSocket 서버 없이 2초 간격 폴링. 요청은 순차 실행, 요청 시간 3.5초 초과 시 중단, 마지막 정상 응답 후 6초 이상 지연 시 숨김 |
| 배포 | `primeval-falcon-491105-i9 / yeongjinsangsa / asia-northeast3`; 루트 `deploy-living.ps1`의 연결 검사와 기존 설정 보존 |
| HTTPS/쿠키 | 배포 후 실제 도메인의 `/live/overlay`는 로그인·쿠키 없이 GET 가능. 관리자 제어에는 기존 로그인 쿠키 필요. OBS에 관리자 비밀번호를 입력하지 않음 |

초기 범위는 PC 웹 컨트롤과 HTML/CSS 할인 배너이다. 아이패드 앱, 가격 편집, 자동 순환, GIF/WebM 생성은 포함하지 않는다.

## 파일과 역할

- `lib/live-overlay.ts`: 공개 타입, 가격 검증, 원화 표시.
- `lib/live-overlay-server.ts`: 관리자 권한, 기존 상품 조회, 가격/노출/품절 검증, 현재 상태와 충돌 방지.
- `lib/use-live-current.ts`: 폴링·시간 제한·오류 시 숨김.
- `app/api/live/products/route.ts`: 방송용 관리자 목록 GET.
- `app/api/live/current/route.ts`: 현재 상태 GET 및 관리자 제어 POST.
- `app/admin/live-control/page.tsx`: PC 검색·페이지 이동·썸네일·가격·선택 상태·송출·숨김.
- `app/live/overlay/page.tsx`, `overlay.css`: 1080×300 투명 배경 할인 배너와 이미지 실패 대체 표시.
- `app/components/AppServices.tsx`, `app/layout.tsx`: OBS 경로에서 주문 알림과 분석 UI 제외. 다른 경로는 기존 구성 유지.
- `app/admin/products/page.tsx`: OBS 방송 컨트롤 진입 링크.
- `supabase/migrations/20261114_live_overlay.sql`: 기존 상품을 참조하는 단일 상태 행, RLS, 서버 전용 권한. 재실행해도 선택 상태 초기화 안 함.
- `scripts/live-overlay-test-runtime.cjs`, `scripts/test-live-overlay.cjs`: 실제 PostgreSQL 엔진(PGlite)과 브라우저 통합 검사. 운영 자격 증명 사용 안 함.
- `next.config.mjs`, `.dockerignore`, `.gcloudignore`: 로컬 OBS 검사 빌드 폴더 분리 및 배포 제외.
- `../tmp/snapshot-live-overlay.cjs`: 공개 상품·이미지 읽기 전용 스냅샷. 운영 쓰기 API 호출 없음.
- `../outputs/live-overlay/`: 테스트 결과, 실제 공개 상품 스냅샷, 화면 캡처. 운영 배포 폴더 외부.

## API 계약

모든 새 응답은 `Cache-Control: no-store, max-age=0`이다. 브라우저가 가격을 수정하는 필드는 받지 않는다.

### GET /api/live/products?q=상품명&offset=0

관리자 서명 로그인 필요. 30개씩 반환하며 이름 검색은 서버에서 처리한다.

```json
{
  "items": [{
    "id": "UUID", "name": "상품명", "image_url": "/api/products/UUID/image",
    "original_price": 209000, "sale_price": 99000,
    "discount_amount": 110000, "discount_percent": 53, "error": null
  }],
  "total": 285, "offset": 0, "next_offset": 30, "has_more": true
}
```

비노출/품절/가격 오류 상품은 error 사유와 함께 표시하고 송출 버튼을 비활성화한다. 저장 시에도 최신 상품 데이터를 재검증한다. 보조 분류용 예약 상품은 목록에서 제외한다. 오류 시 예시 상품으로 대체하지 않는다.

### GET /api/live/current

OBS 공개 읽기 전용. 숨김이면 product는 null. 조회할 때마다 기존 상품에서 최신 가격과 노출 상태를 확인한다. 이미지 버전은 저장된 이미지 데이터의 해시를 사용해 이미지 교체 후 브라우저 캐시를 회피한다.

```json
{
  "visible": true,
  "product": {
    "id": "UUID", "name": "상품명", "image_url": "/api/products/UUID/image?v=HASH",
    "original_price": 209000, "sale_price": 99000,
    "discount_amount": 110000, "discount_percent": 53, "error": null
  },
  "revision": 1, "error": null
}
```

가격·삭제·품절·비노출 오류에서는 200과 visible=false/product=null/error 사유를 반환한다. DB/설정 장애에는 503과 visible=false/product=null을 반환한다. 오버레이는 오류 안내로 화면을 가리지 않고 배너 자체를 숨긴다. 컨트롤에 오류를 안내한다.

### POST /api/live/current

기존 서명 관리자 세션 및 동일 출처 Origin 검증 필요. 최신 GET 응답의 revision을 사용한다.

```json
{"product_id":"UUID","visible":true,"revision":0}
```

숨기기:

```json
{"visible":false,"revision":1}
```

성공 응답은 GET current와 동일. revision을 1 증가시킨다. 가격 등 임의 필드/형식 오류 400, 인증 실패 401, 출처 오류 403, 다른 창의 변경과 충돌 409, 상품 사용 불가 422, 저장/조회 실패 503. 중복 클릭은 UI에서 잠그고 서버에서 revision 비교 갱신으로 보호한다. POST를 자동 재시도하지 않고 결과 불명확 시 현재 상태를 다시 조회한다.

## 가격 및 이미지 예외

정상가 > 0, 라이브 판매가 ≥ 0, 라이브 판매가 ≤ 정상가인 안전한 정수 원화만 허용한다. 할인액 = 정상가−판매가, 할인율 = Math.round(할인액/정상가×100). 0원 판매와 정상가 동일 판매는 허용한다. 누락/null/문자/소수/잘못된 범위의 값은 오류이다.

현재 상품이 유효하지 않으면 과거 상품 가격을 보존하지 않는다. API/네트워크 오류에서도 배너를 숨긴다. 이미지가 없거나 로딩에 실패하면 이미지 영역에 안내를 표시하고 가격은 서버가 확인한 해당 상품의 값만 사용한다.

현재 저장된 상태가 invalid가 되어도 상태 행 자체를 자동 수정하지 않는다. 데이터를 정정하면 다음 조회에 복구된다. 다른 상품으로 바꾸거나 숨기면 관리자의 명시적 조작으로 상태가 바뀐다.

## 운영 적용 전 조건과 배포

사용자 확인 전에는 아래 작업을 실행하지 않는다.

1. 서비스의 기존 설정 및 현재 트래픽 리비전을 별도로 기록한다. 신규 기능 외에 마케팅·결제·문자·상품·주문 설정을 변경하지 않는다.
2. 승인 후 지정 운영 DB에 `supabase/migrations/20261114_live_overlay.sql`만 적용한다. 기존 상품/주문 행은 변경하지 않는다. 서비스 역할 외의 상태 테이블 접근 불가를 검증한다.
3. Cloud Run에 `LIVE_OVERLAY_ENABLED=true`를 추가한다. 기존 `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `PAYAPP_LINK_VALUE`를 재사용한다. 이 값들은 서버 환경/Secret Manager에만 둔다. 새 비밀값을 소스나 HTML에 넣지 않는다. 설정 누락 시 기능은 503으로 닫힌다.
4. 루트 `deploy-living.ps1 -CheckOnly`로 DNS/LB/NEG 연결을 확인하고, 같은 스크립트로 배포한다. 현재 필요한 마케팅 배포 옵션 및 기존 환경 변수를 보존한다. 연결 오류 시 다른 프로젝트로 배포하거나 DNS를 자동 변경하지 않는다.
5. 실제 `https://리빙라방.com`에서 기존 관리자 로그인을 다시 하고 상품 목록·현재 상태·대표 이미지·권한·PC UI·상품 A/B 전환을 확인한다. 테스트 주문·결제·문자는 수행하지 않는다. 관리자 DPAPI 자격 증명은 로그에 출력하지 않는다.
6. 실제 OBS 브라우저 소스에서 투명도, 전환, 재접속을 확인한다. 기본 Cloud Run 주소 확인만으로 운영 완료 처리하지 않는다.

롤백: 먼저 OBS에서 소스를 숨긴다. 승인 범위 내에서 `LIVE_OVERLAY_ENABLED=false`로 비활성화하거나 배포 직전에 기록한 리비전으로 Cloud Run 트래픽을 복구한다. 이전 리비전 이름을 과거 기록에서 추정하지 않는다. 기존 상품/주문이나 새 상태 테이블을 삭제하지 않는다. 상태 테이블은 권한이 닫힌 채 남겨둘 수 있다.

## OBS 사용 절차

아래 주소는 운영 배포 후 실제 사용자 도메인에서 접근을 확인한 주소이다.

- PC 컨트롤: `https://리빙라방.com/admin/live-control`
- OBS 브라우저 소스: `https://리빙라방.com/live/overlay`
- 권장 소스 크기: 너비 1080, 높이 300.

1. OBS 소스 추가 → 브라우저 → 위 오버레이 URL 입력 → 너비 1080 / 높이 300.
2. OBS 미리보기에서 배너 바깥이 투명한지 확인한다. 소스를 화면 상단으로 옮기고 세로 방송 플랫폼 UI를 피해 위치·크기를 조절한다.
3. 소스 내부 여백이 필요하면 `?x=0&y=20`처럼 픽셀 좌표를 URL에 추가한다. 기본값은 0,0이며 늘어난 여백에 맞춰 배너가 소스 안에 들어가도록 축소된다. 전체 화면 배경은 투명하다.
4. PC 웹브라우저의 별도 창에서 관리자 로그인 후 컨트롤을 연다.
5. 상품명을 검색하고 실제 이미지·정상가·판매가를 확인한 뒤 방송 송출을 누른다.
6. 새로고침 없이 약 2초+응답 시간 후 배너 변경을 확인한다. 상품 B 선택, 그래픽 숨기기, 다시 송출도 확인한다.
7. OBS 소스를 새로고침하거나 OBS를 다시 열면 서버에 저장한 현재 상품이 복구된다. 자동 복구를 원하면 OBS의 비활성 시 소스 종료 옵션을 상황에 맞게 설정한다.

단일 방송 공용 상태이다. 여러 OBS 소스가 같은 URL을 사용하면 모두 같은 상품이 표시된다. 컨트롤에서 선택한 상품을 공개 조회할 수 있는 구조이며 제어 권한은 제공하지 않는다.

## 로컬 재현과 검증 증거

공개 상품 스냅샷은 루트에서 `node tmp/snapshot-live-overlay.cjs`로 읽기만 한다. 저장된 데이터로 로컬 검사는 `node .production-deploy/scripts/test-live-overlay.cjs`를 실행한다. 기존 로컬 PGlite 및 Playwright/Edge 의존성을 사용한다. 브라우저의 외부 HTTP 접속은 차단하며 결제·문자 설정은 비활성화한다. 테스트는 실제 migration을 두 번 적용하고 실제 PostgreSQL 권한과 FK를 검사한다.

빌드: `.production-deploy`에서 `npm run build`. 기존 회귀 검사: 루트에서 `node tmp/test-product-save-fix.cjs`, `node tmp/test-product-image-route.cjs`, `node tmp/test-admin-navigation.cjs`, `node tmp/test-catalog-navigation.cjs`, `node tmp/test-living-changes.cjs`.

최종 통합 검사 결과와 캡처는 `../outputs/live-overlay/test-results.json` 및 PNG를 참고한다. 실제 OBS 프로세스/일반 설치 경로/Windows 설치 목록에서는 OBS를 찾지 못했으므로 실제 OBS Chromium에서의 최종 검증은 미완료이다. 브라우저 에뮬레이션 결과를 실제 OBS 확인으로 보고하지 않는다. 운영 도메인 새 경로 검증도 미배포로 아직 수행하지 않았다.

### 2026-11-14 검증 결과

- 통합 검사 42개 통과: 실제 공개 상품 2개의 이름/이미지/가격, 목록 검색/페이지 분할, 할인 계산, 역할 쿠키 위조/비로그인/다른 출처/가격 주입 차단, 동시 revision 충돌, 품절/비노출/메타데이터 노출/삭제 처리, 실제 SQL RLS 및 외래키.
- Edge Chromium 별도 컨트롤·오버레이 탭에서 A→B 무새로고침 전환, 재접속 복원, 숨김/재표시, body/html 투명도, API 실패 후 이전 가격 제거, 가격 오류 숨김, 540×150 축소 및 y=20 여백, 좁은 컨트롤 화면 가로 넘침 없음 확인.
- `npm run build` 통과: 48개 정적 페이지 생성 및 타입 검사. 기존 경고와 이미지 직접 표시 관련 Next 이미지 최적화 권고가 있음. 원본 상품 이미지 호환성을 위해 기존 img 방식을 사용.
- 상품 저장·이미지 API·관리자 탐색·상품 URL 탐색·상품/주문 관련 기존 회귀 검사 5종 통과. 오류 복구 검사의 의도된 실패 로그는 테스트 fixture에서 발생.
- 실제 OBS 검증과 운영 적용/운영 도메인 새 경로 검증은 미완료. 실제 공개 상품 목록은 읽기 전용으로 조회했으며 조회 시 전체 285개. 공개 목록 전체를 로컬에 복제한 것은 아니고 실제 대표 상품 2개와 경계조건 fixture를 사용했다.
- 캡처: `../outputs/live-overlay/overlay-product-a.png`, `control-desktop.png`, `control-narrow.png`.

## 2026-11-14 운영 적용 (사용자 승인 후)

- 사용자의 ‘배포’ 승인 후, Aside의 기존 인증으로 지정 Supabase 프로젝트 `iuqettindwhdhrxdfpip`에 접속했다.
- `20261114_live_overlay.sql` 적용 성공. 초기 상태 숨김, 상품 없음. RLS 활성화와 익명/일반 계정의 읽기·쓰기 권한 없음, 서버 역할 읽기·갱신 권한을 실제 SQL 결과로 확인했다.
- 루트 `deploy-living.ps1`에 `-EnableLiveOverlay` 옵션을 추가했다. 기존 DNS/LB/NEG 검사 및 지정 프로젝트·서비스·리전 고정을 유지한다. 활성화에는 `--update-env-vars LIVE_OVERLAY_ENABLED=true`를 사용하고 기존 설정을 보존한다.
- 첫 배포 리비전 `yeongjinsangsa-00160-nxx`, 실제 도메인 공개 검사 12개 통과. 이후 기존 마케팅 소스에 아직 운영 DB에 없는 담당자 스키마 참조가 있어 호환 처리 후 재배포 중이다.
- 호환 처리: 담당자 테이블/함수가 아직 없으면 기존 영상별 통계·등록·수정 UI가 동작한다. 담당자 기능은 해당 스키마가 모두 준비된 경우에만 표시하고 manager_id를 전송한다. 실제 DB 장애나 기존 영상 통계 오류는 계속 오류로 처리한다. 담당자 migration이나 기존 영상 담당자 배정은 실행하지 않았다.
- 호환성 검사 5개와 기존 마케팅 격리 통합 검사 151개, 타입 검사 통과.
- 첫 배포 전후 상품 289행의 ID/이름/가격/수량 지문과 주문 1,406건 동일. 기존 환경 설정 해시 모두 동일하고 LIVE_OVERLAY_ENABLED만 추가됨. 기존 마케팅·결제·문자 설정 보존.
- 관리자 DPAPI 자격 증명은 현재 실행 환경에서 해독 실패. Aside 기존 관리자 세션이 없고 Vault 잠금/브라우저 연결 중단으로 실제 로그인 후 제어 UI 검증이 보류 중이다. 역할 쿠키/서명을 임의 생성하지 않았다.
- 실제 OBS 앱 검증은 여전히 미완료. 공개 오버레이는 로그인 없이 접근하며 비로그인/역할 쿠키만 있는 사용자의 목록·제어는 401로 차단됨.
- 증거: `../outputs/live-overlay/production-before.json`, `production-after.json`, `production-db-before.json`, `production-db-migrated.json`, `production-db-after.json`, `production-smoke.json`, `production-error-check.json`.
- 배포 직전 운영 리비전은 `yeongjinsangsa-00159-q56`이다. 긴급 코드 롤백이 필요하면 해당 리비전으로 트래픽을 복구하고 새 상태 테이블은 삭제하지 않는다.


### 최종 운영 검증

- 최종 리비전 `yeongjinsangsa-00161-hxf`, 트래픽 100%. 지정 배포 스크립트로 DNS/LB/NEG 연결 검사 후 배포했다.
- 최종 실제 도메인 검사 12개 통과. 1080×300 Edge Chromium에서 HTML/body 투명 배경, 정상 상태 응답의 반복 갱신, 주문 알림 요청 없음, JavaScript 오류 없음 확인.
- 확인 시 현재 선택된 쉬젤 러반 316원터치 중저압냄비_5L의 실제 이미지·정상가 218,000원·판매가 55,000원·할인액 163,000원·할인율 75%가 공개 오버레이에 표시됨. 현재 상태 revision=5. 이번 배포 검증에서는 현재 선택 상태를 덮어쓰거나 숨기지 않음.
- 상품 289행의 주요 데이터 지문과 주문 1,406건 유지. 기존 환경 값/비밀 참조 변경 0건, LIVE_OVERLAY_ENABLED만 추가됨.
- 기존 담당자 기능의 미적용 스키마를 처리하는 호환성 검사 5개 및 마케팅 통합 검사 151개 통과. 담당자 migration 및 영상 담당자 데이터 변경 없음.
- 관리자 로그인 직접 검증 제한: DPAPI 해독 실패와 Aside Vault 잠금. Vault 비밀번호 메뉴 접근 중 Aside 연결이 끊겨 요구 인증 방식도 아직 확인하지 못함. 실제 OBS 앱 검증은 설치/실행 환경 미확인으로 남아 있음.
- 운영 배너 캡처: `../outputs/live-overlay/production-overlay.png`. 브라우저 확인 결과: `production-browser.json`. 임시 `production-overlay-hidden.png`라는 파일명에도 불구하고 캡처 시점에는 선택된 배너가 표시되어 있었으며 최종 파일명은 production-overlay.png로 정리함.


# 페이앱 결제 연동

운영 소스: `.production-deploy/`. 계좌이체·토스 흐름은 유지하고 페이앱을 별도 수단으로 제공합니다.

## 서버 환경변수

Cloud Run `primeval-falcon-491105-i9 / asia-northeast3 / yeongjinsangsa`에 아래 값을 설정합니다.

- `PAYAPP_USER_ID`: 페이앱 판매자 아이디
- `PAYAPP_LINK_KEY`: 판매자 설정 → 연동 정보 → 연동 Key
- `PAYAPP_LINK_VALUE`: 판매자 설정 → 연동 정보 → 연동 Value
- `PAYAPP_ENABLED`: `true` (위 세 값 설정 및 가맹점 결제 이용 가능 여부 확인 후 활성화)

Key·Value는 Google Secret Manager에 보관하고 Cloud Run에 secret reference로 연결합니다. 로그인 비밀번호는 연동 코드에 사용하지 않습니다. 비밀값을 `.env.production`, Docker build context, 소스에 넣지 않습니다.

## 흐름

1. `/cart`가 `/api/payapp/request`에서 활성화 상태를 조회합니다. 설정이 없으면 페이앱 준비중 버튼이 비활성화됩니다.
2. POST 요청에서 DB의 상품 가격·재고·배송비로 총액을 계산하고 화면 총액과 비교합니다. 주문 UUID는 재시도에도 유지해 중복 생성하지 않습니다.
3. 주문과 상품 저장 후 페이앱 REST API를 호출합니다. `smsuse=n`으로 결제 요청 SMS를 보내지 않습니다.
4. 인증된 `/api/payapp/feedback` 통보에서 판매자 아이디·Key·Value·서명·금액·거래번호를 검증합니다. 완료(4), 전체 취소(8/32/9/64), 부분취소(70/71)를 반영하며 중복 및 늦은 완료 통보가 취소·배송 상태를 덮어쓰지 않게 합니다.
5. `/payment/payapp`은 서명된 조회 토큰으로 서버 반영을 확인합니다. 리다이렉트 값만으로 완료 처리하지 않습니다.

공통 통보 URL은 별도 설정하지 않아도 됩니다. 각 결제 요청에 `https://xn--oi2bm5bw2c73c.com/api/payapp/feedback`을 전달합니다.

전체 취소는 `결제취소`, 부분취소는 `환불확인필요`로 표시합니다. 관리자 환불 실행은 페이앱 판매자 사이트에서 진행하며 이 기능은 취소 통보를 수신합니다. 결제 요청 결과가 불명확하면 자동 재요청하지 않고 내 주문 확인을 안내합니다. 부분취소 금액의 자동 정산은 포함하지 않습니다.

## 검증·배포

- `node scripts/test-payapp.cjs` (DB·페이앱 mock, 실제 주문·문자·결제 요청 없음)
- `npm run build`
- 루트 `deploy-living.ps1`로 연결 검증 후 배포
- 실제 사용자 도메인의 config API, 주문서, 관리자 로그인으로 반영 확인

계정에 직접 로그인해 연동 Key·Value를 확보하고 루트 `.local-secrets/`에 DPAPI 암호화로 보관했습니다. 사용자 승인 후 운영 Secret Manager 두 리소스에 저장하고 서버 계정에 해당 리소스의 읽기 권한을 부여했습니다. 사용자가 SQL Editor에서 결제 컬럼 추가를 완료했고, 실제 도메인의 준비 확인 API가 enabled=true를 반환하는 것을 확인했습니다. Cloud Run의 PAYAPP_ENABLED=true 설정 및 Secret Manager 연결이 적용되어 있습니다. 실제 결제창 및 실제 결제 성공 검증은 완료되지 않았습니다.

공식 매뉴얼: https://www.payapp.kr/dev_center/dev_center01.html

## 운영 DB 사전 준비

2026-10-08 사용자가 SQL Editor에서 기존 SQL을 적용한 뒤 운영 컬럼 읽기 검증으로 추가 완료를 확인했습니다. 동일 환경을 새로 준비할 때는 아래 SQL을 적용합니다.

`supabase/migrations/20260820_add_toss_payment_fields.sql`

SQL Editor에서 위 파일 내용(결제 컬럼 4개 및 인덱스 추가)을 실행하거나 DB 연결을 로컬 `.env.local`의 `SUPABASE_DB_URL`에 설정한 뒤:

```powershell
node scripts/run-migration.mjs supabase/migrations/20260820_add_toss_payment_fields.sql
```

새 결제 활성화 API는 컬럼 존재 여부까지 검사하므로 키만 설정해도 DB가 준비되지 않았다면 버튼은 계속 비활성화됩니다.

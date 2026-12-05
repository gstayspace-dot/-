# 거래처별 배송비 — 1단계

이 단계는 DB 마이그레이션과 계산 코어만 제공합니다. UI와 기존 주문/결제의 배송비 계산은 변경하지 않습니다. 2026-11-16 사용자 배포 지시에 따라 운영 DB 적용 및 서비스 배포를 완료했습니다. 운영 리비전은 `yeongjinsangsa-00207-yaf`이며 트래픽 100%를 적용했습니다.

## DB

`supabase/migrations/20261116_supplier_shipping.sql`은 트랜잭션 안에서 다음을 수행합니다.

- `suppliers` 생성: UUID `id`, 고유 `name`, `free_shipping_threshold`(기본 50,000원), `shipping_fee`(기본 4,000원), `created_at`.
- 국내수입원A~K 11개 시드. 재실행 시 기존 배송비 설정을 보존합니다.
- `products.supplier_id`와 조회용 인덱스 추가. 기존 상품은 NULL을 유지하며 거래처를 임의 배정하지 않습니다. 연결된 거래처 삭제는 외래키로 차단합니다.
- RLS 활성화. 거래처 조회/변경은 서버의 `service_role`에서만 허용합니다.

DB 연결 환경변수가 준비된 상태에서 `.production-deploy` 디렉터리에서 적용:

```powershell
node scripts/run-migration.mjs supabase/migrations/20261116_supplier_shipping.sql
```

## 코어 사용

`lib/supplier-shipping.ts`:

```ts
const items = [
  { supplier_id: 'supplier-a-uuid', price: 25000, quantity: 2 },
  { supplier_id: 'supplier-b-uuid', price: 10000, quantity: 1 },
]
groupCartItemsBySupplier(items) // Map<supplier_id, items[]>
calculateSupplierShipping(items) // { groups: [{ supplier_id, items, subtotal, shippingFee }, ...], totalShippingFee: 4000 }
calculateTotalShippingFee(items) // 4000
```

합계는 원 단위 정수 단가 × 수량이며, 거래처별 50,000원 이상이면 무료, 미만이면 4,000원입니다. 빈 장바구니는 0원입니다. 미지정 거래처, 잘못된 금액/수량, 안전한 정수 범위를 초과한 합계는 오류로 처리합니다.

각 계산 함수에 두 번째 인자로 DB의 `{ id, free_shipping_threshold, shipping_fee }[]`를 전달하면 거래처별 설정을 사용합니다. 전달한 정책에 장바구니 거래처가 누락되면 오류가 발생합니다. 향후 주문 API에 연결할 때 가격·거래처·정책은 서버에서 DB로 조회해야 합니다.

검증 (`.production-deploy`에서):

```powershell
node scripts/test-supplier-shipping.cjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
```

DB 테스트는 기존 `../tmp/marketing-test-runtime/node_modules/@electric-sql/pglite` 의존성을 사용한 격리 PostgreSQL에서 수행합니다. 운영 DB 연결 없이 시드·재실행·기존 행 보존·외래키·권한을 검사합니다.

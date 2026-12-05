# 상담 주문 가져오기

- 관리자 링크: `https://xn--oi2bm5bw2c73c.com/admin/orders/import`
- 주문 목록의 `캡처·문자로 주문 가져오기`에서도 동일하게 이용합니다.
- 관리자 로그인 → 한 고객 문자 또는 JPG/PNG/WEBP 캡처 최대 3장(합계 10MB) → AI 분석 → 실제 상품·수량 선택 → 원본 확인 → 주문서 반영 → 배송주소·문자 발송 여부 확인 → 등록.
- 분석과 주문서 반영은 주문 생성이나 문자 발송을 하지 않습니다.
- AI 추출은 `OPENAI_ORDER_MODEL`로 선택하며 기본값은 `gpt-4.1-mini-2025-04-14`입니다.
- API 키는 Secret Manager `living-order-ai-key`의 버전을 Cloud Run `OPENAI_API_KEY`에 연결합니다. 키를 소스나 NEXT_PUBLIC 환경변수에 넣지 마세요.
- 서버 요청은 OpenAI Responses API, 이미지 입력, strict JSON schema, `store:false`를 사용합니다. 사이트는 원본 이미지/문자를 별도로 저장하거나 로그에 출력하지 않습니다. OpenAI 측 데이터 정책과는 별개입니다.
- 서버는 이미지 서명, 파일 총량, 문자 길이, 관리자 인증, 출력 스키마 및 수량을 검증합니다. 한 인스턴스에서 동시 분석 2개, 분당 12회를 제한합니다(프로젝트 전체 요금 한도는 OpenAI에서 별도 설정).
- 입력 문자와 원본 이미지 바이트로 계산한 고정 UUID를 주문 ID로 사용해 동일 원본의 재등록/동시 재전송을 DB 기본키로 차단합니다. 수정·크롭·순서 변경된 캡처나 다른 내용으로 보내면 다른 원본으로 간주됩니다. 일반적인 의미상 중복 주문 검출은 아닙니다.
- 상품 가격은 최종 등록 시 DB에서 다시 조회합니다. 실제 상품 선택과 사람의 검토가 필요합니다. AI가 모르는 필드는 비워둡니다.
- 일반 수동 주문, 주문 목록 30건 표시, 주소 검색·직접 입력, 문자 제외 기능은 유지합니다.

키 교체: Secret Manager에 새 버전을 추가하고, 운영 서비스 `yeongjinsangsa`의 `OPENAI_API_KEY` 참조 버전을 변경합니다. 프로젝트는 `primeval-falcon-491105-i9`, 리전은 `asia-northeast3`입니다. 이전 키는 OpenAI에서 폐기합니다.

검증: 저장소 루트의 `tmp/test-consultation.cjs`, `tmp/test-admin-order.cjs`, `tmp/test-order-entry.cjs`, `tmp/test-admin-address.cjs`. 실제 API 테스트에는 가상 고객/공개 주소를 담은 테스트 문장과 생성한 PNG만 사용했습니다. 실제 주문은 테스트로 생성하지 않습니다.

공식 API 문서:
- https://developers.openai.com/api/docs/guides/structured-outputs
- https://developers.openai.com/api/docs/guides/images-vision

상품 자동 확인: 상담 분석 직후 상품명과 색상·규격으로 자동 검색합니다. 전체 검색 결과가 하나이고 확인 메모가 없을 때만 자동 선택합니다. 옵션 검색이 실패해 기본 키워드로 재검색한 후보나 복수 결과는 수동 선택합니다. 검색 동시 실행은 최대 3개이며 입력 중 재검색하지 않습니다. 검증: tmp/test-auto-product.cjs.

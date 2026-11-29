리빙라방 — 시크릿 라운지형 확정 적용 준비
선택일: 2026-11-29
상태: 소유자가 시크릿 라운지형 선택. 코드 준비만 완료하며 운영 배포/모드 전환은 하지 않음.

확정 범위
1. 승인된 9:16 사진 표지와 입장 화면 그대로 유지
2. 입장 후 모바일/PC 헤더만 시크릿 라운지형으로 변경
3. 상단은 PRIVATE SHOP · 입장 완료 / 로고 / WELCOME INSIDE /
   리빙라방 시크릿 쇼핑 / 안내 문구 / 검색창 / 상품 탭으로 구성
4. 상단에 상품 사진·특정 상품명·가격·할인율·할인 배너 없음
5. 가격과 상품 사진은 기존 상품 목록/상세에서만 표시
6. 일반 쇼핑몰, 기존 상품/검색/분류/장바구니/주문/결제 데이터와 로직 유지

표지 보존
PrivatePortal.tsx, PrivateShop.module.css, entrance-v2.webp 및 기존 입장 페이지/API의
5개 SHA-256 해시가 선택 전과 동일합니다. cover-preservation.json에 기록했습니다.
배포 해시는 GitHub 텍스트의 LF 기준이며 원본 로컬 해시는 cover-preservation-local.json에
별도 보관합니다. 줄바꿈 처리 외 표지 내용·이미지·레이아웃은 변경하지 않습니다.
시크릿 라운지 스타일은 별도의 SecretLounge.module.css에서 private storefront
내부에만 적용하므로 표지와 일반 모드에 영향을 주지 않습니다.
이 패키지가 설치할 표지는 앞서 선택한 v2 사진 표지이며, 운영은 현재 일반 모드입니다.

DB 관리자 회신 후 순서
1. 프로젝트 ID/설정 행 1개/RLS/anon·authenticated 접근 차단/service_role 권한 확인
2. 관리자 설정 읽기·일반 모드 저장·새로고침 유지 결과 확인
3. python check_db_ready.py 로 실제 DB 행의 updatedAt이 앱에서 보이는지 확인
   normal/revision=0/updatedAt=null만 보이면 fallback이므로 완료 처리하지 않음
4. 현재 운영 리비전/소스 확인: 준비 기준 yeongjinsangsa-00278-wuc
5. 아래 수동 workflow 실행으로 선택된 코드만 배포. 중앙 모드는 그대로 유지
6. /admin/design 미리보기에서 표지/입장/헤더와 모바일 상품 검색 확인
7. DB 검증 후 프라이빗 모드 적용 및 새로고침·입장·일반 디자인 복구 검증

GitHub 배치 경로
patch/ 내 7개 파일 → patches/private-shop-v2/<앱 상대경로>
manifest.json, cover-preservation.json, stage.py, promote.py, check_db_ready.py,
README.txt → patches/private-shop-v2/
workflow.yml → .github/workflows/private-shop-v2.yml
기존 v2 사진 헤더/할인 시안/비공개 가격표 시안은 선택안이 아닙니다.
이 선택안이 이전 적용 준비 ZIP을 대체합니다. 헤더에 kitchen-v2.webp를 사용하지 않습니다.

배포 보호
워크플로는 수동 실행 전용. DB 회신 전에는 실행하지 않습니다.
운영275 소스와 원본 파일 해시가 맞는 경우에만 7개 지정 파일을 적용합니다.
전체 타입/린트 검사, 기존 런타임과 공개 빌드 설정 유지, 무트래픽 후보 배포,
기본 화면/설정/OBS/관리자 인증/표지 자산 검증 후 동시 배포 여부를 확인해 승격합니다.
운영 리비전이나 소스가 달라지면 검증을 우회하지 말고 최신 소스로 다시 준비합니다.
오래된 work/living-labang 전체 코드나 prepare_deploy.py(272 기준)를 배포하지 마세요.

DB 스키마는 이전 관리자 전달 파일과 동일합니다. 시크릿 라운지 선택 때문에
추가 테이블/가격 데이터/회원 인증을 만들 필요는 없습니다.
일반 모드 유지, 실제 주문·결제·문자 발송은 이 준비 작업에서 수행하지 않습니다.

준비 검증 결과
- 운영 소스 기반 전체 TypeScript 검사 및 변경 파일 lint 통과 (기존 ref/img 경고 유지)
- 실제 컴포넌트를 이용한 프로덕션 미리보기 빌드 성공
- 390px/320px에서 가로 넘침과 상단 메뉴 글자 잘림 없음, 로고/장바구니 겹침 없음
- PC 반응형 가로 넘침 없음
- 렌더링된 header 내 상품 img=0, 상품 상세 링크=0, 원 단위 가격/할인율=0
- 실제 공개 상품 API로 냄비 검색 결과 23개 및 초기화 확인
- 기존 카탈로그/검색/장바구니 처리 코드 보존 검사 통과
- 표지·입장 5개 파일 해시 일치 확인
- DB 중앙 행 조회는 별도 check_db_ready.py와 관리자 회신으로 확인 후 전환

# 운영 소스 참고본 (읽기 전용)

- 이 브랜치는 리빙라방.com 에서 지금 100% 서비스 중인 Cloud Run 리비전 `yeongjinsangsa-00353-nuk` 의 실제 빌드 원본입니다.
- 비밀값 파일(.env.local 등), node_modules, 빌드 결과물은 뺐습니다.
- `main` 브랜치는 2026-08 의 오래된 코드이며, push 하면 자동 배포되어 운영이 되돌아갑니다. `main` 에 push 하지 마세요.
- 실제 변경은 `fix/product-cart-confirm` 브랜치의 `patches/<이름>/` 방식으로 후보 배포 → 승인 후 반영합니다.

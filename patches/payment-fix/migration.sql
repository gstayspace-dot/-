-- 리빙라방 페이앱 기존 결제 링크 보관. 주문/상품/회원 데이터 삭제 없음.
BEGIN;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payapp_link_encrypted text;
COMMENT ON COLUMN public.orders.payapp_link_encrypted IS 'AES-256-GCM encrypted existing PayApp URL, authenticated to order ID, transaction and payment amount';
NOTIFY pgrst, 'reload schema';
COMMIT;
-- 확인: 아래 조회 결과에 payapp_link_encrypted / text가 나와야 합니다.
SELECT column_name, data_type FROM information_schema.columns
WHERE table_schema='public' AND table_name='orders' AND column_name='payapp_link_encrypted';

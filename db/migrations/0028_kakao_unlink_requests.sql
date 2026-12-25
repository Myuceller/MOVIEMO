-- 카카오 회원번호나 요청 원문은 보관하지 않는다. 확인한 요청은 즉시 삭제한다.
CREATE TABLE moviemo.kakao_unlink_requests (
  user_id uuid PRIMARY KEY,
  requested_at timestamptz NOT NULL DEFAULT now()
);

-- 프로필 생성 전 끊긴 연결도 Auth 계정 삭제와 함께 정리한다.
-- 독립 PostgreSQL 개발 환경에서는 Supabase Auth 스키마가 없다.
DO $$
BEGIN
  IF to_regclass('auth.users') IS NOT NULL THEN
    ALTER TABLE moviemo.kakao_unlink_requests ADD CONSTRAINT kakao_unlink_owner
      FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END;
$$;

REVOKE ALL ON moviemo.kakao_unlink_requests FROM PUBLIC;
ALTER TABLE moviemo.kakao_unlink_requests ENABLE ROW LEVEL SECURITY;

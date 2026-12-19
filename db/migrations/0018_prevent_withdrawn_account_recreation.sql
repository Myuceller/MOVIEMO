-- 인증을 통과한 직후 다른 탭에서 탈퇴할 수 있다. 실제로 새 행이 생길 때만 확인해
-- 기존 회원의 ON CONFLICT DO NOTHING 조회에는 추가 인증 조회를 발생시키지 않는다.
CREATE FUNCTION scenelog.check_new_account_owner() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  -- 탈퇴 트랜잭션은 같은 키의 배타 잠금을 잡는다. 대기 중인 요청과의 교착을 피한다.
  IF NOT pg_try_advisory_xact_lock_shared(hashtextextended(NEW.user_id, 0)) THEN
    RAISE EXCEPTION 'Account withdrawal in progress' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM auth.users WHERE id = NEW.user_id::uuid AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Inactive account' USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION scenelog.check_new_account_owner() FROM PUBLIC;

-- Supabase Auth가 없는 독립 PostgreSQL 개발 환경에서는 별도 계정 데이터를 사용한다.
DO $$
BEGIN
  IF to_regclass('auth.users') IS NOT NULL THEN
    CREATE TRIGGER check_new_profile_owner
      AFTER INSERT ON scenelog.profiles
      FOR EACH ROW EXECUTE FUNCTION scenelog.check_new_account_owner();
    CREATE TRIGGER check_new_archive_owner
      AFTER INSERT ON scenelog.archive_owners
      FOR EACH ROW EXECUTE FUNCTION scenelog.check_new_account_owner();
  END IF;
END;
$$;

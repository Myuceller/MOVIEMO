-- 이전 버전의 API도 게스트에게 회원 프로필을 만들어 주지 않도록 한다.
-- 탈퇴 중이거나 삭제된 계정은 0018의 check_new_profile_owner가 먼저 검사한다.
CREATE FUNCTION scenelog.reject_guest_profile() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM auth.users WHERE id = NEW.user_id::uuid AND is_anonymous IS TRUE
  ) THEN
    RAISE EXCEPTION 'Guest profile requires a linked account' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION scenelog.reject_guest_profile() FROM PUBLIC;

-- 독립 PostgreSQL 환경에는 Auth가 없을 수 있다. 충돌로 생략한 INSERT에는 조회가 필요 없다.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_attribute
    WHERE attrelid = to_regclass('auth.users') AND attname = 'is_anonymous' AND NOT attisdropped
  ) THEN
    CREATE TRIGGER check_new_profile_permanent_account
      AFTER INSERT ON scenelog.profiles
      FOR EACH ROW EXECUTE FUNCTION scenelog.reject_guest_profile();
  END IF;
END;
$$;

-- 구버전 저장도 마지막에 소유자 행의 revision을 갱신하므로 이때 트랜잭션 전체를 중단한다.
CREATE FUNCTION scenelog.reject_merged_archive_update() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Archive already merged' USING ERRCODE = '55000';
END;
$$;

REVOKE ALL ON FUNCTION scenelog.reject_merged_archive_update() FROM PUBLIC;

-- 이전 대상의 최초 기록과 탈퇴 시 연쇄 삭제는 허용한다.
CREATE TRIGGER prevent_merged_archive_update
  BEFORE UPDATE ON scenelog.archive_owners
  FOR EACH ROW WHEN (OLD.merged_into_user_id IS NOT NULL)
  EXECUTE FUNCTION scenelog.reject_merged_archive_update();

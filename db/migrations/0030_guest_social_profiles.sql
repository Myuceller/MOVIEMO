-- 기존 API의 익명 프로필 생성은 계속 막는다. 새 서버가 검증한 본인만
-- 프로필을 처음 만들 수 있도록 해당 트랜잭션에서만 ID를 지정한다.
CREATE OR REPLACE FUNCTION moviemo.reject_guest_profile() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF current_setting('moviemo.verified_guest_id', true) IS DISTINCT FROM NEW.user_id
    AND EXISTS (
      SELECT 1 FROM auth.users WHERE id = NEW.user_id::uuid AND is_anonymous IS TRUE
    ) THEN
    RAISE EXCEPTION 'Unverified guest profile' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

-- 병합과 동시에 시작된 요청이 기존 프로필 삭제를 기다렸다가 다시 만드는 경우도 막는다.
-- Auth를 사용하지 않는 로컬 PostgreSQL에도 이 제약은 적용한다.
CREATE FUNCTION moviemo.reject_merged_profile() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM moviemo.archive_owners
    WHERE user_id = NEW.user_id AND merged_into_user_id IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Account already merged' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION moviemo.reject_merged_profile() FROM PUBLIC;

CREATE TRIGGER prevent_merged_profile
  AFTER INSERT ON moviemo.profiles
  FOR EACH ROW EXECUTE FUNCTION moviemo.reject_merged_profile();

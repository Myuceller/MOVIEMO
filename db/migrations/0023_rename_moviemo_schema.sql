ALTER SCHEMA scenelog RENAME TO moviemo;

-- 이름 변경 후에도 PL/pgSQL 본문과 함수의 search_path에는 이전 이름이 남는다.
-- 기존 함수를 교체해 트리거 연결, 소유자와 실행 권한을 유지한다.
CREATE OR REPLACE FUNCTION moviemo.grant_starter_title() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  INSERT INTO moviemo.user_achievements (user_id, title_id, unlocked_at)
  VALUES (NEW.user_id, 'first-seat', NEW.created_at);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION moviemo.make_profile_display_name_unique() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM moviemo.profiles
    WHERE lower(btrim(display_name)) = lower(btrim(NEW.display_name)) AND user_id <> NEW.user_id
  ) THEN
    NEW.display_name := rtrim(left(btrim(NEW.display_name), 21)) || ' ' || left(md5(NEW.user_id), 8);
  END IF;
  RETURN NEW;
END;
$$;

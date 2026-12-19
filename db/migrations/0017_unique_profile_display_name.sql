-- 닉네임(profiles.display_name)은 대소문자와 앞뒤 공백을 무시하고 한 사람만 쓸 수 있습니다.

-- 1) 이미 겹치는 이름은 먼저 만든 프로필만 그대로 두고, 나머지에는 아이디에서 만든 8자 코드를 붙여 구분합니다.
--    (21자 이하로 줄인 이름 + 공백 + 8자 = 30자 이하라서 기존 길이 제한을 넘지 않습니다.)
WITH ranked AS (
  SELECT user_id,
         row_number() OVER (PARTITION BY lower(btrim(display_name)) ORDER BY created_at, user_id) AS position
  FROM scenelog.profiles
)
UPDATE scenelog.profiles AS profile
SET display_name = rtrim(left(btrim(profile.display_name), 21)) || ' ' || left(md5(profile.user_id), 8),
    updated_at = now()
FROM ranked
WHERE ranked.user_id = profile.user_id AND ranked.position > 1;

-- 2) 이후에는 DB가 중복을 직접 막습니다.
CREATE UNIQUE INDEX profiles_display_name_unique_idx ON scenelog.profiles (lower(btrim(display_name)));

-- 3) 가입 직후 자동으로 만들어지는 프로필이 같은 이름과 겹치면, 가입이 실패하지 않도록 이름 뒤에 아이디에서 만든 8자 코드를 붙입니다.
--    (닉네임을 직접 바꾸는 경우는 여기서 바꾸지 않고, 앱이 "이미 사용 중"이라고 알려 줍니다.)
CREATE FUNCTION scenelog.make_profile_display_name_unique() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = scenelog, pg_temp
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM scenelog.profiles
    WHERE lower(btrim(display_name)) = lower(btrim(NEW.display_name)) AND user_id <> NEW.user_id
  ) THEN
    NEW.display_name := rtrim(left(btrim(NEW.display_name), 21)) || ' ' || left(md5(NEW.user_id), 8);
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION scenelog.make_profile_display_name_unique() FROM PUBLIC;

CREATE TRIGGER profiles_unique_display_name
BEFORE INSERT ON scenelog.profiles
FOR EACH ROW EXECUTE FUNCTION scenelog.make_profile_display_name_unique();

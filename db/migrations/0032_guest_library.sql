-- 재시도 키는 소유자별로 한 번만 사용한다. 구버전 앱은 키를 보내지 않는다.
ALTER TABLE moviemo.film_lists ADD COLUMN creation_key uuid, ADD COLUMN creation_hash text;
ALTER TABLE moviemo.tier_lists ADD COLUMN creation_key uuid, ADD COLUMN creation_hash text;
CREATE UNIQUE INDEX film_list_creation ON moviemo.film_lists(owner_id, creation_key)
  WHERE creation_key IS NOT NULL;
CREATE UNIQUE INDEX tier_list_creation ON moviemo.tier_lists(owner_id, creation_key)
  WHERE creation_key IS NOT NULL;

-- 프로필을 먼저 지우는 탈퇴 재시도에서도 이전 소유자의 저장소 폴더를 찾을 수 있어야 한다.
CREATE TABLE moviemo.merged_avatar_folders (
  source_id text PRIMARY KEY,
  owner_id text NOT NULL CHECK (source_id <> owner_id),
  saved_path text CHECK (saved_path LIKE source_id || '/%' AND saved_path ~ '^[a-f0-9-]+/[a-f0-9-]+\.webp$')
);
CREATE INDEX merged_avatar_owner ON moviemo.merged_avatar_folders(owner_id);
REVOKE ALL ON moviemo.merged_avatar_folders FROM PUBLIC;
ALTER TABLE moviemo.merged_avatar_folders ENABLE ROW LEVEL SECURITY;

-- 업로드 시도마다 행을 추가하지 않고 프로필마다 한 구간만 기록한다.
ALTER TABLE moviemo.profiles
  ADD COLUMN avatar_window_start timestamptz,
  ADD COLUMN avatar_attempts integer NOT NULL DEFAULT 0;

-- 전체 공개 링크와 별개로, 소유자가 직접 발견에 소개한 리스트만 등록한다.
CREATE TABLE moviemo.list_publications (
  list_id uuid PRIMARY KEY REFERENCES moviemo.film_lists(id) ON DELETE CASCADE,
  listed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX list_publications_recent ON moviemo.list_publications (listed_at DESC, list_id);

-- 무비모 선정작은 고정 식별자, 회원 리스트는 현재 게시 건만 참조한다.
-- 발견 노출을 취소했다가 재등록해도 예전 저장 내역은 복원하지 않는다.
CREATE TABLE moviemo.list_bookmarks (
  user_id text NOT NULL REFERENCES moviemo.profiles(user_id) ON DELETE CASCADE,
  curated_id text CHECK (curated_id ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
  member_list_id uuid REFERENCES moviemo.list_publications(list_id) ON DELETE CASCADE,
  saved_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(curated_id, member_list_id) = 1),
  UNIQUE (user_id, curated_id),
  UNIQUE (user_id, member_list_id)
);
CREATE INDEX list_bookmarks_publication ON moviemo.list_bookmarks (member_list_id)
  WHERE member_list_id IS NOT NULL;

REVOKE ALL ON moviemo.list_publications, moviemo.list_bookmarks FROM PUBLIC;
ALTER TABLE moviemo.list_publications ENABLE ROW LEVEL SECURITY;
ALTER TABLE moviemo.list_bookmarks ENABLE ROW LEVEL SECURITY;

-- 기존 앱 버전에서 리스트를 수정하더라도 다시 공개할 때는 다시 동의해야 한다.
CREATE FUNCTION moviemo.cancel_list_publication()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM moviemo.list_publications WHERE list_id = NEW.id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION moviemo.cancel_list_publication() FROM PUBLIC;

CREATE TRIGGER cancel_list_publication
AFTER UPDATE OF visibility, items ON moviemo.film_lists
FOR EACH ROW
WHEN (NEW.visibility <> 'public' OR jsonb_array_length(NEW.items) = 0)
EXECUTE FUNCTION moviemo.cancel_list_publication();

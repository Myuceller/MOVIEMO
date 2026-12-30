-- 열람 대상(collection_visibility)은 그대로 두고, 그 대상에게 보여줄 항목을 따로 선택한다.
-- 기존 공개 설정을 유지한다. 새 컬렉션은 계속 나만 보기로 시작한다.
ALTER TABLE moviemo.profiles
  ADD COLUMN share_ratings boolean NOT NULL DEFAULT true,
  ADD COLUMN share_reviews boolean NOT NULL DEFAULT true;

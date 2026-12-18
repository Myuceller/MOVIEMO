-- 익명 기록 이전이 끝난 뒤 지연된 저장을 막고, 같은 계정의 재시도만 허용한다.
-- 탈퇴 계정과 연결된 빈 익명 보관함도 함께 정리한다.
ALTER TABLE scenelog.archive_owners
  ADD COLUMN merged_into_user_id text
    REFERENCES scenelog.archive_owners(user_id) ON DELETE CASCADE
    CHECK (merged_into_user_id <> user_id);

CREATE INDEX archive_owners_merged_into_idx ON scenelog.archive_owners(merged_into_user_id)
  WHERE merged_into_user_id IS NOT NULL;

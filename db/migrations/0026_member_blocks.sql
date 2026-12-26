-- 양쪽이 차단한 경우 한 사람이 해제해도 상대방의 선택은 유지한다.
CREATE TABLE moviemo.member_blocks (
  blocker_id text NOT NULL REFERENCES moviemo.profiles(user_id) ON DELETE CASCADE,
  blocked_id text NOT NULL REFERENCES moviemo.profiles(user_id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);

CREATE INDEX member_blocks_blocked_idx ON moviemo.member_blocks (blocked_id, blocker_id);
REVOKE ALL ON moviemo.member_blocks FROM PUBLIC;
ALTER TABLE moviemo.member_blocks ENABLE ROW LEVEL SECURITY;

-- 비회원이거나 작성자가 탈퇴한 경우에는 기존 공개 범위만 적용한다.
CREATE FUNCTION moviemo.members_blocked(first_id text, second_id text)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM moviemo.member_blocks
    WHERE (blocker_id = first_id AND blocked_id = second_id)
       OR (blocker_id = second_id AND blocked_id = first_id)
  )
$$;
REVOKE ALL ON FUNCTION moviemo.members_blocked(text, text) FROM PUBLIC;

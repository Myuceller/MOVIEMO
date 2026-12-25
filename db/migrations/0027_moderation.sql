CREATE TABLE moviemo.member_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id text NOT NULL REFERENCES moviemo.profiles(user_id) ON DELETE CASCADE,
  target_user_id text NOT NULL REFERENCES moviemo.profiles(user_id) ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN ('profile', 'review', 'group_post')),
  target_id text NOT NULL CHECK (length(target_id) <= 128),
  reason text NOT NULL CHECK (reason IN ('abuse', 'privacy', 'spam', 'copyright', 'other')),
  details text NOT NULL DEFAULT '' CHECK (length(details) <= 500),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'resolved', 'dismissed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  CHECK (reporter_id <> target_user_id),
  CHECK ((target_type = 'profile') = (target_id = '')),
  CHECK ((status = 'pending') = (decided_at IS NULL)),
  CHECK (status = 'pending' OR details = '')
);
CREATE UNIQUE INDEX member_reports_pending_target
  ON moviemo.member_reports (reporter_id, target_user_id, target_type, target_id)
  WHERE status = 'pending';
CREATE INDEX member_reports_history ON moviemo.member_reports (reporter_id, created_at DESC);
CREATE INDEX member_reports_target ON moviemo.member_reports (target_user_id);
CREATE INDEX member_reports_queue ON moviemo.member_reports (created_at) WHERE status = 'pending';

-- 신고자가 탈퇴해도 별도로 결정된 제한은 유지하고 대상 회원이 탈퇴하면 삭제한다.
CREATE TABLE moviemo.contribution_restrictions (
  case_id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES moviemo.profiles(user_id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX contribution_restrictions_user ON moviemo.contribution_restrictions (user_id, expires_at);

-- 감사 기록에는 회원 ID, 신고 설명 또는 글 내용을 복사하지 않는다.
CREATE TABLE moviemo.moderation_actions (
  case_id uuid,
  operator_id text NOT NULL CHECK (operator_id ~ '^[a-zA-Z0-9_-]{1,48}$'),
  db_role text NOT NULL DEFAULT session_user,
  action text NOT NULL CHECK (action IN ('pending', 'inspect', 'resolve', 'dismiss', 'restrict', 'restrictions', 'restore', 'purge')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX moderation_actions_created ON moviemo.moderation_actions (created_at);

REVOKE ALL ON moviemo.member_reports, moviemo.contribution_restrictions, moviemo.moderation_actions FROM PUBLIC;
ALTER TABLE moviemo.member_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE moviemo.contribution_restrictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE moviemo.moderation_actions ENABLE ROW LEVEL SECURITY;

-- 기존 양방향 차단에 더해 제재 중인 작성자(second_id)의 공개물은 비회원에게도 숨긴다.
-- 작성자 본인의 조회와 탈퇴는 그대로 허용한다.
CREATE OR REPLACE FUNCTION moviemo.members_blocked(first_id text, second_id text)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM moviemo.member_blocks
    WHERE (blocker_id = first_id AND blocked_id = second_id)
       OR (blocker_id = second_id AND blocked_id = first_id)
  ) OR (first_id IS DISTINCT FROM second_id AND EXISTS (
    SELECT 1 FROM moviemo.contribution_restrictions
    WHERE user_id = second_id AND expires_at > now()
  ))
$$;

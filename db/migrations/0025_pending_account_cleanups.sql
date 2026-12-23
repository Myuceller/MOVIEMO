-- 인증 계정이 사라진 뒤에도 중단된 정리를 찾을 수 있도록 Auth FK를 두지 않는다.
CREATE TABLE moviemo.pending_account_cleanups (
  user_id uuid PRIMARY KEY,
  requested_at timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON moviemo.pending_account_cleanups FROM PUBLIC;
ALTER TABLE moviemo.pending_account_cleanups ENABLE ROW LEVEL SECURITY;

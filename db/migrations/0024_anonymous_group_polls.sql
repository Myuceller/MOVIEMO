-- 임시 뷰는 이름 변경 후에도 원본 테이블을 참조하므로 먼저 정리해야 한다.
DO $$
BEGIN
  IF to_regclass('scenelog.group_poll_votes') IS NOT NULL THEN
    RAISE EXCEPTION 'Retire the temporary 0023 views before applying migration 0024.';
  END IF;
END;
$$;

-- 이전에 만든 투표의 공개 범위와 구버전의 기본값을 유지한다.
ALTER TABLE moviemo.group_polls
  ADD COLUMN is_anonymous boolean NOT NULL DEFAULT false;

-- 0023 서버는 투표자 ID를 그대로 반환한다. 롤백해도 익명 표가 보이지 않도록
-- 기존 이름으로는 공개 표만 읽고 쓰게 한다. 원본의 FK, 인덱스, RLS는 유지된다.
ALTER TABLE moviemo.group_poll_votes RENAME TO group_poll_ballots;

CREATE VIEW moviemo.group_poll_votes WITH (security_invoker = true) AS
  SELECT ballot.group_id, ballot.poll_id, ballot.candidate_id, ballot.user_id, ballot.created_at
  FROM moviemo.group_poll_ballots ballot
  WHERE EXISTS (
    SELECT 1 FROM moviemo.group_polls poll
    WHERE poll.id = ballot.poll_id AND NOT poll.is_anonymous
  )
  WITH CHECK OPTION;

REVOKE ALL ON moviemo.group_poll_votes FROM PUBLIC;

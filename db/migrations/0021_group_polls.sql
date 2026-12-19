-- A group can run several polls at once, each with its own deadline and candidates.
CREATE TABLE scenelog.group_polls (
  id uuid PRIMARY KEY,
  group_id uuid NOT NULL REFERENCES scenelog.friend_groups(id) ON DELETE CASCADE,
  -- The poll stays with the group when its creator deletes their account.
  creator_id text REFERENCES scenelog.profiles(user_id) ON DELETE SET NULL,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 60),
  allows_multiple boolean NOT NULL DEFAULT true,
  -- No deadline means the poll stays open until someone ends it.
  closes_at timestamptz,
  -- Only set when a member picks the film, for example to break a tie.
  decided_candidate_id uuid,
  watched_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (group_id, id)
);

CREATE TABLE scenelog.group_poll_candidates (
  id uuid PRIMARY KEY,
  group_id uuid NOT NULL,
  poll_id uuid NOT NULL,
  added_by text REFERENCES scenelog.profiles(user_id) ON DELETE SET NULL,
  movie jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (group_id, poll_id, id),
  FOREIGN KEY (group_id, poll_id) REFERENCES scenelog.group_polls(group_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX group_poll_candidates_movie_idx
  ON scenelog.group_poll_candidates(poll_id, (movie->>'id'));

-- Leaving a group or removing a candidate also removes the related votes.
CREATE TABLE scenelog.group_poll_votes (
  group_id uuid NOT NULL,
  poll_id uuid NOT NULL,
  candidate_id uuid NOT NULL,
  user_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (poll_id, user_id, candidate_id),
  FOREIGN KEY (group_id, poll_id, candidate_id)
    REFERENCES scenelog.group_poll_candidates(group_id, poll_id, id) ON DELETE CASCADE,
  FOREIGN KEY (group_id, user_id)
    REFERENCES scenelog.group_members(group_id, user_id) ON DELETE CASCADE
);
CREATE INDEX group_poll_votes_candidate_idx ON scenelog.group_poll_votes(candidate_id);

-- Copy the old "watch together" films and votes into one poll per group.
-- The old rows are left untouched, so an app version from before this migration keeps working.
INSERT INTO scenelog.group_polls(id, group_id, creator_id, title, created_at)
SELECT gen_random_uuid(), g.id, g.owner_id, '다음에 볼 영화', min(s.created_at)
FROM scenelog.group_shares s JOIN scenelog.friend_groups g ON g.id = s.group_id
WHERE s.movie_category = 'watchlist'
GROUP BY g.id, g.owner_id;

INSERT INTO scenelog.group_poll_candidates(id, group_id, poll_id, added_by, movie, created_at)
SELECT DISTINCT ON (s.group_id, s.movie->>'id')
  s.id, s.group_id, p.id, s.author_id, s.movie, s.created_at
FROM scenelog.group_shares s JOIN scenelog.group_polls p ON p.group_id = s.group_id
WHERE s.movie_category = 'watchlist'
ORDER BY s.group_id, s.movie->>'id', s.created_at, s.id;

INSERT INTO scenelog.group_poll_votes(group_id, poll_id, candidate_id, user_id, created_at)
SELECT v.group_id, c.poll_id, c.id, v.user_id, v.created_at
FROM scenelog.group_movie_votes v
JOIN scenelog.group_shares s
  ON s.group_id = v.group_id AND s.id = v.share_id AND s.movie_category = 'watchlist'
JOIN scenelog.group_poll_candidates c
  ON c.group_id = v.group_id AND c.movie->>'id' = s.movie->>'id';

REVOKE ALL ON scenelog.group_polls, scenelog.group_poll_candidates, scenelog.group_poll_votes
  FROM PUBLIC;
ALTER TABLE scenelog.group_polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE scenelog.group_poll_candidates ENABLE ROW LEVEL SECURITY;
ALTER TABLE scenelog.group_poll_votes ENABLE ROW LEVEL SECURITY;

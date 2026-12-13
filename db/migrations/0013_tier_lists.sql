-- Topic tier lists are separate from personal movie ratings and film playlists.
CREATE TABLE scenelog.tier_lists (
  id uuid PRIMARY KEY,
  owner_id text NOT NULL REFERENCES scenelog.profiles(user_id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 60),
  visibility text NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'friends', 'public')),
  ranks jsonb NOT NULL CHECK (jsonb_typeof(ranks) = 'array'),
  items jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(items) = 'array'),
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tier_lists_owner_idx ON scenelog.tier_lists(owner_id, updated_at DESC);
REVOKE ALL ON scenelog.tier_lists FROM PUBLIC;
ALTER TABLE scenelog.tier_lists ENABLE ROW LEVEL SECURITY;

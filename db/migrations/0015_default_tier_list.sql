-- Each account has at most one default tier list; ordinary lists remain independent.
ALTER TABLE scenelog.tier_lists ADD COLUMN is_default boolean NOT NULL DEFAULT false;
ALTER TABLE scenelog.tier_lists ADD COLUMN seen_movie_ids jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(seen_movie_ids) = 'array');
CREATE UNIQUE INDEX tier_lists_one_default_per_owner
  ON scenelog.tier_lists(owner_id) WHERE is_default;

-- Run in a transaction. Abort if another object or schema has taken its place.
SET LOCAL lock_timeout = '3s';
DO $$
BEGIN
  IF obj_description(to_regnamespace('scenelog'), 'pg_namespace') IS DISTINCT FROM 'moviemo:0023:temporary-views'
     OR to_regclass('moviemo.schema_migrations') IS NULL THEN
    RAISE EXCEPTION 'Expected the temporary schema for migration 0023';
  END IF;
END $$;

DROP VIEW
  scenelog.archive_movies,
  scenelog.archive_owners,
  scenelog.film_lists,
  scenelog.follows,
  scenelog.friend_groups,
  scenelog.friendships,
  scenelog.group_members,
  scenelog.group_movie_votes,
  scenelog.group_poll_candidates,
  scenelog.group_poll_votes,
  scenelog.group_polls,
  scenelog.group_share_watchers,
  scenelog.group_shares,
  scenelog.profiles,
  scenelog.tier_lists,
  scenelog.user_achievements,
  scenelog.viewing_logs,
  scenelog.watchlist,
  scenelog.schema_migrations RESTRICT;
DROP SCHEMA scenelog RESTRICT;

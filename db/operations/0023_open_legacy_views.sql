-- Only during the handover between web releases. Run in the 0023 transaction.
CREATE SCHEMA scenelog;
COMMENT ON SCHEMA scenelog IS 'moviemo:0023:temporary-views';
REVOKE ALL ON SCHEMA scenelog FROM PUBLIC;

-- Use caller privileges and the original tables' RLS policies. No data is copied.
CREATE VIEW scenelog.archive_movies WITH (security_invoker = true) AS SELECT * FROM moviemo.archive_movies;
CREATE VIEW scenelog.archive_owners WITH (security_invoker = true) AS SELECT * FROM moviemo.archive_owners;
CREATE VIEW scenelog.film_lists WITH (security_invoker = true) AS SELECT * FROM moviemo.film_lists;
CREATE VIEW scenelog.follows WITH (security_invoker = true) AS SELECT * FROM moviemo.follows;
CREATE VIEW scenelog.friend_groups WITH (security_invoker = true) AS SELECT * FROM moviemo.friend_groups;
CREATE VIEW scenelog.friendships WITH (security_invoker = true) AS SELECT * FROM moviemo.friendships;
CREATE VIEW scenelog.group_members WITH (security_invoker = true) AS SELECT * FROM moviemo.group_members;
CREATE VIEW scenelog.group_movie_votes WITH (security_invoker = true) AS SELECT * FROM moviemo.group_movie_votes;
CREATE VIEW scenelog.group_poll_candidates WITH (security_invoker = true) AS SELECT * FROM moviemo.group_poll_candidates;
CREATE VIEW scenelog.group_poll_votes WITH (security_invoker = true) AS SELECT * FROM moviemo.group_poll_votes;
CREATE VIEW scenelog.group_polls WITH (security_invoker = true) AS SELECT * FROM moviemo.group_polls;
CREATE VIEW scenelog.group_share_watchers WITH (security_invoker = true) AS SELECT * FROM moviemo.group_share_watchers;
CREATE VIEW scenelog.group_shares WITH (security_invoker = true) AS SELECT * FROM moviemo.group_shares;
CREATE VIEW scenelog.profiles WITH (security_invoker = true) AS SELECT * FROM moviemo.profiles;
CREATE VIEW scenelog.tier_lists WITH (security_invoker = true) AS SELECT * FROM moviemo.tier_lists;
CREATE VIEW scenelog.user_achievements WITH (security_invoker = true) AS SELECT * FROM moviemo.user_achievements;
CREATE VIEW scenelog.viewing_logs WITH (security_invoker = true) AS SELECT * FROM moviemo.viewing_logs;
CREATE VIEW scenelog.watchlist WITH (security_invoker = true) AS SELECT * FROM moviemo.watchlist;
CREATE VIEW scenelog.schema_migrations WITH (security_invoker = true) AS
  SELECT * FROM moviemo.schema_migrations OFFSET 0;
REVOKE ALL ON ALL TABLES IN SCHEMA scenelog FROM PUBLIC;

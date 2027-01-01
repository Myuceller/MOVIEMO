import "server-only";
import { achievements } from "@/lib/achievements";
import type { DatabaseClient } from "@/server/db/pool";
import type { Overview, Period, TitleStats } from "@/types/admin";
import { profiles, periodStart } from "./queries";

const calendar = `SELECT (now() AT TIME ZONE 'Asia/Seoul')::date AS today`;
const intervalStart = periodStart("$1");

// 기록 작성일과 영화 관람일은 다르다. 재관람은 매 회차를 집계한다.
export async function overview(client: DatabaseClient, period: Period): Promise<Overview> {
  const { rows } = await client.query<Overview>(
    `
    WITH clock AS (${calendar}), accounts AS (${profiles}),
    dates AS (SELECT today - n AS day FROM clock, generate_series(0,$1::int - 1) n),
    previous_logs AS (
      SELECT user_id, rating_tenths, btrim(review, E' \\t\\n\\r') <> '' reviewed
      FROM moviemo.viewing_logs JOIN accounts USING(user_id)
      WHERE viewing_logs.created_at >= ${intervalStart} - ($1::int * interval '24 hours')
        AND viewing_logs.created_at < ${intervalStart}
    ), logs AS (
      SELECT l.user_id, l.movie_id, l.rating_tenths, btrim(l.review, E' \\t\\n\\r') <> '' reviewed,
        (l.created_at AT TIME ZONE 'Asia/Seoul')::date AS day
      FROM moviemo.viewing_logs l JOIN accounts a USING(user_id)
      WHERE l.created_at >= ${intervalStart} AND l.created_at <= now()
    ), joined AS (
      SELECT (created_at AT TIME ZONE 'Asia/Seoul')::date AS day, count(*) total
      FROM accounts WHERE created_at >= ${intervalStart} AND created_at <= now() GROUP BY 1
    ), daily AS (
      SELECT day, count(*) records, count(DISTINCT user_id) writers, count(*) FILTER (WHERE reviewed) reviews
      FROM logs GROUP BY day
    ), films AS (
      SELECT l.movie_id, m.metadata->>'title' name, m.metadata->'genres' genres
      FROM logs l JOIN moviemo.archive_movies m USING (user_id, movie_id)
    ), popular AS (
      SELECT coalesce(nullif(min(name),''), '제목 없음') name, count(*) AS count
      FROM films GROUP BY movie_id ORDER BY count DESC, movie_id LIMIT 10
    ), genres AS (
      SELECT genre name, count(*) AS count FROM films,
        LATERAL (SELECT DISTINCT jsonb_array_elements_text(CASE WHEN jsonb_typeof(genres) = 'array' THEN genres ELSE '[]'::jsonb END) AS genre) unique_genres
      WHERE genre <> '' GROUP BY genre ORDER BY count DESC, genre LIMIT 10
    ), scores AS (
      SELECT to_char(rating_tenths / 10.0, 'FM0.0') name, count(*) AS count
      FROM logs WHERE rating_tenths IS NOT NULL GROUP BY rating_tenths ORDER BY rating_tenths DESC
    )
    SELECT (SELECT count(*)::int FROM accounts) profiles,
      (SELECT count(*)::int FROM accounts a WHERE EXISTS (
        SELECT 1 FROM moviemo.member_reports r WHERE r.target_user_id = a.user_id AND r.status = 'pending'
      )) reported,
      (SELECT count(*)::int FROM accounts a WHERE EXISTS (
        SELECT 1 FROM moviemo.contribution_restrictions r WHERE r.user_id = a.user_id AND r.expires_at > now()
      )) restricted,
      (SELECT json_build_object(
        'average', round(avg(rating_tenths) / 10, 2),
        'records', count(*), 'writers', count(DISTINCT user_id), 'reviews', count(*) FILTER (WHERE reviewed),
        'joined', (SELECT count(*) FROM accounts
          WHERE created_at >= ${intervalStart} - ($1::int * interval '24 hours') AND created_at < ${intervalStart})
      ) FROM previous_logs) previous,
      coalesce((SELECT json_agg(latest) FROM (
        SELECT user_id id, display_name name, guest, created_at joined
        FROM accounts ORDER BY created_at DESC, user_id LIMIT 5
      ) latest), '[]') recent,
      (SELECT count(*)::int FROM accounts WHERE guest) guests, count(DISTINCT user_id)::int writers,
      count(rating_tenths)::int rated, round(avg(rating_tenths) / 10, 2)::float8 average,
      (SELECT json_agg(json_build_object('date', d.day, 'joined', coalesce(j.total,0),
        'writers', coalesce(s.writers,0), 'records', coalesce(s.records,0), 'reviews', coalesce(s.reviews,0))
        ORDER BY d.day) FROM dates d LEFT JOIN joined j USING(day) LEFT JOIN daily s USING(day)) AS days,
      coalesce((SELECT json_agg(popular) FROM popular),'[]') movies,
      coalesce((SELECT json_agg(genres) FROM genres),'[]') genres,
      coalesce((SELECT json_agg(scores) FROM scores),'[]') ratings
    FROM logs`,
    [period],
  );
  return rows[0];
}

export async function titleStats(client: DatabaseClient, period: Period): Promise<TitleStats> {
  const { rows } = await client.query<TitleStats>(
    `
    WITH accounts AS (${profiles}), unlocked AS (
      SELECT title_id, count(*) holders, count(*) FILTER (WHERE unlocked_at >= ${intervalStart} AND unlocked_at <= now()) recent
      FROM moviemo.user_achievements JOIN accounts USING(user_id) GROUP BY title_id
    ), worn AS (SELECT equipped_title, count(*) equipped FROM accounts GROUP BY equipped_title)
    SELECT (SELECT count(*)::int FROM accounts) profiles,
      json_agg(json_build_object('id', id, 'holders', coalesce(holders,0), 'equipped', coalesce(equipped,0),
        'recent', coalesce(recent,0))) titles
    FROM unnest($2::text[]) id LEFT JOIN unlocked ON title_id = id LEFT JOIN worn ON equipped_title = id`,
    [period, achievements.map((item) => item.id)],
  );
  return rows[0];
}

import type { DatabaseClient } from "@/server/db/pool";
import type { SocialTasteSummary } from "@moviemo/types";
import { CAN_VIEW_COLLECTION_SQL, CAN_VIEW_RATINGS_SQL } from "./collection-visibility";

const FAVOURITE_GENRE_COUNT = 2;

interface TasteRow {
  genres: string[] | null;
  averageRating: string | null;
  topTitle: string | null;
  topRating: string | null;
  sharedCount: number | null;
}

/**
 * What a friend's records say about their taste: the genres they watch most, their average
 * star rating, their highest rated film and how many films the viewer has also recorded.
 * Only call this for a profile whose collection the viewer is allowed to see.
 */
export async function readTasteSummary(
  client: DatabaseClient,
  viewerId: string,
  profileId: string,
): Promise<SocialTasteSummary | null> {
  const { rows: [row] } = await client.query<TasteRow>(`
    WITH visible_profile AS (
      SELECT p.user_id, ${CAN_VIEW_RATINGS_SQL} AS show_ratings
      FROM moviemo.profiles p WHERE p.user_id = $2
        AND ${CAN_VIEW_COLLECTION_SQL} AND NOT moviemo.members_blocked($1, p.user_id)
    ), latest AS (
      SELECT DISTINCT ON (l.movie_id) l.movie_id,
             CASE WHEN p.show_ratings THEN l.rating_tenths END AS rating_tenths, l.created_at
      FROM moviemo.viewing_logs l JOIN visible_profile p ON p.user_id = l.user_id
      ORDER BY l.movie_id, l.created_at DESC, l.position DESC
    ), genre_counts AS (
      SELECT genre, count(*) AS films FROM latest
        JOIN moviemo.archive_movies m ON m.user_id = $2 AND m.movie_id = latest.movie_id,
        jsonb_array_elements_text(COALESCE(m.metadata->'genres', '[]'::jsonb)) AS genre
      GROUP BY genre
    )
    SELECT
      (SELECT array_agg(genre ORDER BY films DESC, genre) FROM (
        SELECT genre, films FROM genre_counts ORDER BY films DESC, genre LIMIT $3
      ) favourite) AS genres,
      (SELECT avg(rating_tenths) / 10.0 FROM latest WHERE rating_tenths IS NOT NULL)::text AS "averageRating",
      top.title AS "topTitle",
      top.rating AS "topRating",
      CASE WHEN $1 = $2 THEN NULL ELSE (
        SELECT count(DISTINCT own.movie_id)::int FROM moviemo.viewing_logs own
        JOIN moviemo.viewing_logs theirs ON theirs.movie_id = own.movie_id AND theirs.user_id = $2
        WHERE own.user_id = $1
      ) END AS "sharedCount"
    FROM visible_profile
    LEFT JOIN LATERAL (
      SELECT m.metadata->>'title' AS title, (latest.rating_tenths / 10.0)::text AS rating
      FROM latest JOIN moviemo.archive_movies m ON m.user_id = $2 AND m.movie_id = latest.movie_id
      WHERE latest.rating_tenths IS NOT NULL
      ORDER BY latest.rating_tenths DESC, latest.created_at DESC LIMIT 1
    ) top ON TRUE`, [viewerId, profileId, FAVOURITE_GENRE_COUNT]);

  if (!row) return null;
  return {
    favouriteGenres: row.genres ?? [],
    averageRating: row.averageRating === null ? null : Number(row.averageRating),
    topRated: row.topTitle === null || row.topRating === null ? null : { title: row.topTitle, rating: Number(row.topRating) },
    sharedCount: row.sharedCount,
  };
}

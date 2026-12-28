import "server-only";
import { getDatabasePool, type DatabasePool } from "@/server/db/pool";
import { ApiError, errorResponse } from "@/server/http/errors";
import type { RatingPeer } from "@/types/rating-peer";
import { archiveSchema, movie } from "./schema";

// ratingPeers와 같은 순서다. 가장 최근 회차의 점수만 비교하고, 기록 시각이 같으면 최초 관람 기록 순서를 따른다.
const READ_RATING_PEERS = `
  WITH history AS (
    SELECT id, movie_id, rating_tenths, date_trunc('milliseconds', created_at) AS logged_at, position
    FROM moviemo.viewing_logs WHERE user_id = $1 AND movie_id <> $2
  ), latest AS (
    SELECT DISTINCT ON (movie_id) id, movie_id, rating_tenths, logged_at,
      first_value(logged_at) OVER first_viewing AS first_at,
      first_value(position) OVER first_viewing AS first_position
    FROM history
    WINDOW first_viewing AS (PARTITION BY movie_id ORDER BY logged_at, position)
    ORDER BY movie_id, logged_at DESC, position DESC
  )
  SELECT json_build_object('id', latest.movie_id, 'title', movie.metadata->>'title',
                           'poster', movie.metadata->>'poster') AS movie,
         json_build_object('id', latest.id, 'watchedOn', coalesce(to_char(log.watched_on, 'YYYY-MM-DD'), ''),
                           'review', log.review, 'spoiler', log.spoiler) AS log
  FROM latest
  JOIN moviemo.viewing_logs log ON log.user_id = $1 AND log.id = latest.id
  JOIN moviemo.archive_movies movie ON movie.user_id = $1 AND movie.movie_id = latest.movie_id
  WHERE latest.rating_tenths = $3
  ORDER BY latest.logged_at DESC, latest.first_at, latest.first_position`;

const peerMovie = movie.pick({ id: true, title: true, poster: true });
const peerLog = archiveSchema.shape.logs.element.pick({ id: true, watchedOn: true, review: true, spoiler: true });

export function createRatingPeersHandler(
  authenticate: (request: Request) => Promise<{ id: string }>,
  getPool: () => DatabasePool = getDatabasePool,
) {
  return async (request: Request) => {
    try {
      const user = await authenticate(request);
      const params = new URL(request.url).searchParams;
      const movieId = movie.shape.id.safeParse(params.get("movieId"));
      const ratingTenths = params.get("ratingTenths");
      if (!movieId.success || !ratingTenths || !/^\d{1,2}$/.test(ratingTenths) || Number(ratingTenths) > 50) {
        throw new ApiError(400, "INVALID_RATING_COMPARISON", "영화와 별점을 확인해 주세요.");
      }
      const client = await getPool().connect();
      try {
        const { rows } = await client.query<RatingPeer>(READ_RATING_PEERS, [user.id, movieId.data, Number(ratingTenths)]);
        const peers = rows.map(row => ({ movie: peerMovie.parse(row.movie), log: peerLog.parse(row.log) }));
        return Response.json({ peers }, { headers: { "Cache-Control": "private, no-store", Vary: "Authorization" } });
      } finally {
        client.release();
      }
    } catch (error) {
      return errorResponse(error);
    }
  };
}

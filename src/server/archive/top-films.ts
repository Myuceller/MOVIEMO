import "server-only";
import { TASTE_CARD_POSTER_COUNT, type TasteCardFilmTitle } from "@/lib/taste-card-details";
import { getDatabasePool, type DatabasePool } from "@/server/db/pool";
import { ApiError, errorResponse } from "@/server/http/errors";
import { ServerTiming } from "@/server/http/server-timing";

// Match the card's latest rating per movie. When the latest timestamps tie, its stable sort
// keeps the order in which movies first appeared in the millisecond-precision log history.
const READ_REMAINING_TOP_FILMS = `
  SELECT owner.revision::float8 AS revision, CASE WHEN owner.revision = $2::bigint THEN (
    WITH history AS (
      SELECT movie_id, rating_tenths, date_trunc('milliseconds', created_at) AS logged_at, position
      FROM scenelog.viewing_logs WHERE user_id = owner.user_id
    ), latest AS (
      SELECT DISTINCT ON (movie_id) movie_id, rating_tenths, logged_at,
        first_value(logged_at) OVER first_viewing AS first_at,
        first_value(position) OVER first_viewing AS first_position
      FROM history
      WINDOW first_viewing AS (PARTITION BY movie_id ORDER BY logged_at, position)
      ORDER BY movie_id, logged_at DESC, position DESC
    ), remaining AS (
      SELECT movie_id, logged_at, first_at, first_position FROM latest
      WHERE rating_tenths = (SELECT max(rating_tenths) FROM latest)
      ORDER BY logged_at DESC, first_at, first_position
      OFFSET $3::int
    )
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', remaining.movie_id, 'title', movie.metadata->>'title')
        ORDER BY remaining.logged_at DESC, remaining.first_at, remaining.first_position), '[]'::jsonb)
    FROM remaining JOIN scenelog.archive_movies movie
      ON movie.user_id = owner.user_id AND movie.movie_id = remaining.movie_id
  ) ELSE '[]'::jsonb END AS films
  FROM scenelog.archive_owners owner WHERE owner.user_id = $1`;

export async function readRemainingTopFilms(
  userId: string,
  revision: number,
  timing: ServerTiming,
  pool: DatabasePool = getDatabasePool(),
): Promise<TasteCardFilmTitle[]> {
  const client = await timing.measure("db_connect", () => pool.connect());
  try {
    const { rows } = await timing.measure("db_query", () => client.query<{ revision: number; films: TasteCardFilmTitle[] }>(
      READ_REMAINING_TOP_FILMS, [userId, revision, TASTE_CARD_POSTER_COUNT],
    ));
    const snapshot = rows[0];
    if ((snapshot?.revision ?? 0) !== revision) {
      throw new ApiError(409, "ARCHIVE_CONFLICT", "영화 기록이 변경됐어요. 최신 취향 카드를 다시 불러와 주세요.");
    }
    return snapshot?.films ?? [];
  } finally {
    client.release();
  }
}

type TopFilmsDependencies = {
  authenticate: (request: Request) => Promise<{ id: string }>;
  read: (userId: string, revision: number, timing: ServerTiming) => Promise<TasteCardFilmTitle[]>;
};

export function createTopFilmsHandler({ authenticate, read }: TopFilmsDependencies) {
  return async (request: Request) => {
    const timing = new ServerTiming();
    try {
      const user = await timing.measure("auth", () => authenticate(request));
      const input = new URL(request.url).searchParams.get("revision");
      const revision = Number(input);
      if (!input || !/^\d+$/.test(input) || !Number.isSafeInteger(revision) || revision > Number.MAX_SAFE_INTEGER - 1) {
        throw new ApiError(400, "INVALID_REVISION", "기록 버전을 확인해 주세요.");
      }
      const films = await read(user.id, revision, timing);
      const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };
      return timing.finish(timing.measureSync("serialize", () => Response.json({ films }, { headers })));
    } catch (error) {
      return timing.finish(errorResponse(error));
    }
  };
}

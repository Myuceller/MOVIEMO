import "server-only";
import { mergeArchiveMovie, type ArchiveMovie } from "@/lib/archive-movies";
import { getDatabasePool, type DatabaseClient, type DatabasePool } from "@/server/db/pool";
import { inTransaction } from "@/server/db/transaction";
import { ApiError } from "@/server/http/errors";
import type { ServerTiming } from "@/server/http/server-timing";
import {
  emptyArchive,
  type ArchiveResponse,
  type ArchiveWrite,
  type RecordDelete,
  type RecordDeleteResponse,
  type RecordWrite,
  type RecordResponse,
  type WatchlistWrite,
  type WatchlistResponse,
} from "@/types/archive";
import { writeSchema } from "./schema";

// 두 조회 모두 한 시점의 revision과 기록을 읽는다. 영화별 조회는 집계 전에 인덱스로 범위를 좁힌다.
function buildArchiveReadQuery(scope: "all" | "movie") {
  const movieFilter = scope === "movie" ? " AND movie_id = $2" : "";
  return `
  SELECT o.revision::float8 AS revision, jsonb_build_object(
    'catalog', COALESCE((SELECT jsonb_agg(m.metadata ORDER BY m.position)
      FROM moviemo.archive_movies m WHERE m.user_id = o.user_id${movieFilter}), '[]'::jsonb),
    'watchlist', COALESCE((SELECT jsonb_agg(w.movie_id ORDER BY w.position)
      FROM moviemo.watchlist w WHERE w.user_id = o.user_id${movieFilter}), '[]'::jsonb),
    'logs', COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id', l.id, 'movieId', l.movie_id, 'rating', l.rating_tenths / 10.0,
      'watchedOn', COALESCE(to_char(l.watched_on, 'YYYY-MM-DD'), ''),
      'review', l.review, 'themes', l.themes, 'spoiler', l.spoiler,
      'createdAt', to_char(l.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
    ) || CASE WHEN l.tier IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('tier', l.tier) END
    ORDER BY l.position) FROM moviemo.viewing_logs l WHERE l.user_id = o.user_id${movieFilter}), '[]'::jsonb)
  ) AS archive FROM moviemo.archive_owners o WHERE o.user_id = $1`;
}

const READ_ARCHIVE = buildArchiveReadQuery("all");
const READ_MOVIE_ARCHIVE = buildArchiveReadQuery("movie");

interface ArchiveReadOptions {
  timing?: ServerTiming;
  movieId?: string;
}

async function readStoredArchive(
  client: DatabaseClient,
  userId: string,
  { timing, movieId }: ArchiveReadOptions = {},
): Promise<ArchiveResponse> {
  const query = () => movieId === undefined
    ? client.query(READ_ARCHIVE, [userId])
    : client.query(READ_MOVIE_ARCHIVE, [userId, movieId]);
  const { rows } = await (timing ? timing.measure("db_query", query) : query());
  if (!rows.length) {
    return { archive: emptyArchive(), revision: 0 };
  }
  const parsed = timing
    ? timing.measureSync("validate", () => writeSchema.safeParse(rows[0]))
    : writeSchema.safeParse(rows[0]);
  if (!parsed.success) {
    throw new ApiError(
      500,
      "ARCHIVE_INVALID",
      "저장된 기록을 읽지 못했습니다. 기록을 덮어쓰지 않고 중단했습니다.",
    );
  }
  return parsed.data;
}

function throwArchiveDatabaseError(error: unknown): never {
  if (error instanceof ApiError) {
    throw error;
  }
  throw new ApiError(
    503,
    "DATABASE_UNAVAILABLE",
    "기록 저장소에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.",
  );
}

export function createArchiveRepository(getDb: () => DatabasePool = getDatabasePool) {
  async function readArchive(userId: string, options: ArchiveReadOptions): Promise<ArchiveResponse> {
    try {
      const connect = () => getDb().connect();
      const { timing } = options;
      const client = await (timing ? timing.measure("db_connect", connect) : connect());
      try {
        return await readStoredArchive(client, userId, options);
      } finally {
        client.release();
      }
    } catch (error) {
      return throwArchiveDatabaseError(error);
    }
  }

  return {
    read(userId: string, timing?: ServerTiming) {
      return readArchive(userId, { timing });
    },
    readMovie(userId: string, movieId: string) {
      return readArchive(userId, { movieId });
    },
    async writeWatchlist(userId: string, body: WatchlistWrite): Promise<WatchlistResponse> {
      try {
        return await inTransaction(getDb(), async (client) => {
          const movieId = body.saved ? body.movie.id : body.movieId;
          await client.query(
            "INSERT INTO moviemo.archive_owners (user_id) VALUES ($1) ON CONFLICT DO NOTHING",
            [userId],
          );
          const {
            rows: [current],
          } = await client.query<{
            revision: number;
            movie: ArchiveMovie | null;
          }>(
            `SELECT revision::float8 AS revision,
              (SELECT metadata FROM moviemo.archive_movies WHERE user_id = $1 AND movie_id = $2) AS movie
            FROM moviemo.archive_owners WHERE user_id = $1 FOR UPDATE`,
            [userId, body.saved ? movieId : null],
          );
          if (current.revision !== body.revision) {
            throw new ApiError(
              409,
              "ARCHIVE_CONFLICT",
              "다른 창이나 기기에서 기록이 변경되었습니다. 최신 기록을 불러온 후 다시 저장해 주세요.",
            );
          }
          if (body.saved) {
            // 이전 웹 버전은 요약에서 찜할 때 빈 줄거리와 상세 조회 완료 표시를 함께 보낼 수 있다.
            const movie = mergeArchiveMovie(current.movie ?? undefined, body.movie);
            const {
              rows: [result],
            } = await client.query<{ revision: number }>(
              `
              WITH movie AS (
                INSERT INTO moviemo.archive_movies (user_id, movie_id, position, metadata)
                VALUES ($1, $2::jsonb->>'id', (SELECT COALESCE(max(position) + 1, 0) FROM moviemo.archive_movies WHERE user_id = $1), $2::jsonb)
                ON CONFLICT (user_id, movie_id) DO UPDATE SET metadata = EXCLUDED.metadata RETURNING movie_id
              ), saved AS (
                INSERT INTO moviemo.watchlist (user_id, movie_id, position)
                SELECT $1, movie_id, (SELECT COALESCE(max(position) + 1, 0) FROM moviemo.watchlist WHERE user_id = $1) FROM movie
                ON CONFLICT (user_id, movie_id) DO NOTHING
              )
              UPDATE moviemo.archive_owners SET revision = revision + 1, updated_at = now()
              WHERE user_id = $1 RETURNING revision::float8 AS revision`,
              [userId, JSON.stringify(movie)],
            );
            return { ...result, saved: true, movieId, movie, removedMovie: false };
          }
          const {
            rows: [result],
          } = await client.query<{ revision: number; removedMovie: boolean }>(
            `
            WITH removed AS (
              DELETE FROM moviemo.watchlist WHERE user_id = $1 AND movie_id = $2 RETURNING movie_id
            ), unused_movie AS (
              DELETE FROM moviemo.archive_movies WHERE user_id = $1 AND movie_id IN (SELECT movie_id FROM removed)
                AND NOT EXISTS (SELECT 1 FROM moviemo.viewing_logs WHERE user_id = $1 AND movie_id = $2)
              RETURNING movie_id
            )
            UPDATE moviemo.archive_owners SET revision = revision + 1, updated_at = now()
            WHERE user_id = $1 RETURNING revision::float8 AS revision, EXISTS (SELECT 1 FROM unused_movie) AS "removedMovie"`,
            [userId, movieId],
          );
          return { ...result, saved: false, movieId };
        });
      } catch (error) {
        return throwArchiveDatabaseError(error);
      }
    },
    async writeLog(userId: string, body: RecordWrite): Promise<RecordResponse> {
      try {
        return await inTransaction(getDb(), async (client) => {
          await client.query(
            "INSERT INTO moviemo.archive_owners (user_id) VALUES ($1) ON CONFLICT DO NOTHING",
            [userId],
          );
          // The same owner lock/revision is shared with full-archive writes.
          const {
            rows: [current],
          } = await client.query<{
            revision: number;
            log_movie_id: string | null;
            movie: ArchiveMovie | null;
          }>(
            `SELECT revision::float8 AS revision,
            (SELECT movie_id FROM moviemo.viewing_logs WHERE user_id = $1 AND id = $2) AS log_movie_id,
            (SELECT metadata FROM moviemo.archive_movies WHERE user_id = $1 AND movie_id = $3) AS movie
            FROM moviemo.archive_owners WHERE user_id = $1 FOR UPDATE`,
            [userId, body.log.id, body.movie.id],
          );
          if (current.revision !== body.revision) {
            throw new ApiError(
              409,
              "ARCHIVE_CONFLICT",
              "다른 창이나 기기에서 기록이 변경되었습니다. 최신 기록을 불러온 후 다시 저장해 주세요.",
            );
          }
          if (
            body.movie.id !== body.log.movieId ||
            (current.log_movie_id !== null && current.log_movie_id !== body.movie.id)
          ) {
            throw new ApiError(400, "INVALID_ARCHIVE", "기록의 영화 정보가 일치하지 않습니다.");
          }
          // Only the selected movie/log are upserted. Other rows and their order stay intact.
          // CTEs keep the mutation in a single DB round trip after the owner lock.
          const movie = mergeArchiveMovie(current.movie ?? undefined, body.movie);
          const log = { ...body.log, createdAt: new Date(body.log.createdAt).toISOString() };
          const {
            rows: [saved],
          } = await client.query<{ revision: number }>(
            `
            WITH saved_movie AS (
              INSERT INTO moviemo.archive_movies (user_id, movie_id, position, metadata)
              VALUES ($1, $2::jsonb->>'id',
                (SELECT COALESCE(max(position) + 1, 0) FROM moviemo.archive_movies WHERE user_id = $1), $2::jsonb)
              ON CONFLICT (user_id, movie_id) DO UPDATE SET metadata = EXCLUDED.metadata
              RETURNING movie_id
            ), saved_log AS (
              INSERT INTO moviemo.viewing_logs
                (user_id, id, movie_id, position, rating_tenths, watched_on, review, themes, tier, spoiler, created_at)
              SELECT $1, $3::jsonb->>'id', saved_movie.movie_id,
                (SELECT COALESCE(max(position) + 1, 0) FROM moviemo.viewing_logs WHERE user_id = $1),
                (($3::jsonb->>'rating')::numeric * 10)::smallint, NULLIF($3::jsonb->>'watchedOn', '')::date,
                $3::jsonb->>'review', $3::jsonb->'themes', $3::jsonb->>'tier',
                ($3::jsonb->>'spoiler')::boolean, ($3::jsonb->>'createdAt')::timestamptz
              FROM saved_movie
              ON CONFLICT (user_id, id) DO UPDATE SET
                rating_tenths = EXCLUDED.rating_tenths, watched_on = EXCLUDED.watched_on,
                review = EXCLUDED.review, themes = EXCLUDED.themes, tier = EXCLUDED.tier,
                spoiler = EXCLUDED.spoiler, created_at = EXCLUDED.created_at
              RETURNING movie_id
            ), removed_watchlist AS (
              DELETE FROM moviemo.watchlist WHERE user_id = $1 AND movie_id IN (SELECT movie_id FROM saved_log)
            )
            UPDATE moviemo.archive_owners SET revision = revision + 1, updated_at = now()
            WHERE user_id = $1 AND EXISTS (SELECT 1 FROM saved_log)
            RETURNING revision::float8 AS revision`,
            [userId, JSON.stringify(movie), JSON.stringify(log)],
          );
          return { movie, log, revision: saved.revision };
        });
      } catch (error) {
        return throwArchiveDatabaseError(error);
      }
    },
    async deleteLog(userId: string, body: RecordDelete): Promise<RecordDeleteResponse> {
      const { logId, movieId, revision } = body;
      try {
        return await inTransaction(getDb(), async client => {
          // 다른 기록 저장과 같은 소유자 행을 잠근다. 삭제 대상이 없으면 버전 변경도 롤백한다.
          const { rows: [owner] } = await client.query<{ revision: number }>(
            `UPDATE moviemo.archive_owners SET revision = revision + 1, updated_at = now()
             WHERE user_id = $1 AND revision = $2 RETURNING revision::float8 AS revision`,
            [userId, revision],
          );
          if (!owner) {
            throw new ApiError(409, "ARCHIVE_CONFLICT", "다른 곳에서 기록이 변경됐어요. 최신 기록을 확인해 주세요.");
          }
          const deleted = await client.query(
            `DELETE FROM moviemo.viewing_logs
             WHERE user_id = $1 AND movie_id = $2 AND id = $3 RETURNING id`,
            [userId, movieId, logId],
          );
          if (!deleted.rows.length) {
            throw new ApiError(409, "ARCHIVE_CONFLICT", "이 영화의 관람 기록을 찾을 수 없어요.");
          }
          const unusedMovie = await client.query(
            `DELETE FROM moviemo.archive_movies WHERE user_id = $1 AND movie_id = $2
               AND NOT EXISTS (SELECT 1 FROM moviemo.viewing_logs WHERE user_id = $1 AND movie_id = $2)
               AND NOT EXISTS (SELECT 1 FROM moviemo.watchlist WHERE user_id = $1 AND movie_id = $2)
             RETURNING movie_id`,
            [userId, movieId],
          );
          return { logId, movieId, revision: owner.revision, removedMovie: unusedMovie.rows.length > 0 };
        });
      } catch (error) {
        return throwArchiveDatabaseError(error);
      }
    },
    async write(userId: string, body: ArchiveWrite): Promise<ArchiveResponse> {
      try {
        return await inTransaction(getDb(), async (client) => {
          await client.query(
            "INSERT INTO moviemo.archive_owners (user_id) VALUES ($1) ON CONFLICT DO NOTHING",
            [userId],
          );
          // Also serializes two simultaneous first saves of the same user.
          await client.query(
            "SELECT revision FROM moviemo.archive_owners WHERE user_id = $1 FOR UPDATE",
            [userId],
          );
          const current = await readStoredArchive(client, userId);
          if (current.revision !== body.revision) {
            throw new ApiError(
              409,
              "ARCHIVE_CONFLICT",
              "다른 창이나 기기에서 기록이 변경되었습니다. 최신 기록을 불러온 후 다시 저장해 주세요.",
            );
          }
          // The current API replaces a personal archive. FK cascades remove old logs/watchlist.
          await client.query("DELETE FROM moviemo.archive_movies WHERE user_id = $1", [userId]);
          await client.query(
            `INSERT INTO moviemo.archive_movies (user_id, movie_id, position, metadata)
            SELECT $1, item->>'id', ordinality - 1, item
            FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS entries(item, ordinality)`,
            [userId, JSON.stringify(body.archive.catalog)],
          );
          await client.query(
            `INSERT INTO moviemo.viewing_logs
            (user_id, id, movie_id, position, rating_tenths, watched_on, review, themes, tier, spoiler, created_at)
            SELECT $1, item->>'id', item->>'movieId', ordinality - 1,
              ((item->>'rating')::numeric * 10)::smallint, NULLIF(item->>'watchedOn', '')::date,
              item->>'review', item->'themes', item->>'tier', (item->>'spoiler')::boolean, (item->>'createdAt')::timestamptz
            FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS entries(item, ordinality)`,
            [userId, JSON.stringify(body.archive.logs)],
          );
          await client.query(
            `INSERT INTO moviemo.watchlist (user_id, movie_id, position)
            SELECT $1, item, ordinality - 1
            FROM jsonb_array_elements_text($2::jsonb) WITH ORDINALITY AS entries(item, ordinality)`,
            [userId, JSON.stringify(body.archive.watchlist)],
          );
          await client.query(
            "UPDATE moviemo.archive_owners SET revision = revision + 1, updated_at = now() WHERE user_id = $1",
            [userId],
          );
          return await readStoredArchive(client, userId);
        });
      } catch (error) {
        return throwArchiveDatabaseError(error);
      }
    },
  };
}

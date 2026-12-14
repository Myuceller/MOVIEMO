import "server-only";
import { z } from "zod";
import { movies as sampleCatalog } from "@/data/movies";
import type { ArchiveMovie } from "@/lib/archive-movies";
import type { DatabaseClient } from "@/server/db/pool";
import { ApiError } from "@/server/http/errors";
import type { ServerTiming } from "@/server/http/server-timing";
import type { PersonalArchive } from "@/types/archive";
import { WATCHED_MOVIES_PER_PAGE } from "@/types/discovery";
import { archiveSchema, movie, writeSchema } from "./schema";

const sampleIdsInDisplayOrder = sampleCatalog.map(({ id }) => id);
// PostgreSQL btrim에 JS String.trim()과 같은 공백을 전달해 감상문 수를 일치시킨다.
const reviewWhitespace = "\u0009\u000a\u000b\u000c\u000d\u0020\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff";

// 영화별 최초 회차는 동점 정렬 순서, 마지막 회차는 현재 평가에 쓰인다.
// 월간 관람 횟수와 최근 14일 달력에는 해당 기간의 재관람도 모두 필요하다.
const READ_DISCOVERY_PROJECTION = `
  WITH history AS (
    SELECT movie_id, id, position, rating_tenths, watched_on, created_at, themes,
      btrim(review, $2) <> '' AS has_review,
      first_value(position) OVER movie_order AS first_position,
      last_value(position) OVER movie_order AS last_position
    FROM scenelog.viewing_logs WHERE user_id = $1
    WINDOW movie_order AS (PARTITION BY movie_id
      ORDER BY date_trunc('milliseconds', created_at), position
      ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING)
  ), watched_movies AS (
    SELECT movie.movie_id, movie.metadata,
      row_number() OVER (ORDER BY array_position($3::text[], movie.movie_id) NULLS LAST,
                                  movie.position, movie.movie_id) AS display_position
    FROM scenelog.archive_movies movie
    JOIN (SELECT DISTINCT movie_id FROM history) watched USING (movie_id)
    WHERE movie.user_id = $1
  )
  SELECT owner.revision::float8 AS revision, owner.updated_at::text AS "updatedAt",
    (SELECT coalesce(json_agg(CASE WHEN display_position <= $4::int
      THEN (metadata || '{"description":""}'::jsonb)::json
      ELSE json_build_array(movie_id, details.title, details.poster, details.year, details.genres,
             details.rating, details.director, details.runtime, details.source, details."detailLoaded")
      END ORDER BY display_position), '[]') FROM watched_movies
      CROSS JOIN LATERAL jsonb_to_record(metadata) AS details(title jsonb, poster jsonb, year jsonb,
        genres jsonb, rating jsonb, director jsonb, runtime jsonb, source jsonb, "detailLoaded" jsonb)
    ) AS catalog,
    (SELECT coalesce(json_agg(movie_id ORDER BY position), '[]') FROM scenelog.watchlist
      WHERE user_id = owner.user_id) AS watchlist,
    compact_history.logs, compact_history.review_count AS "reviewCount"
  FROM scenelog.archive_owners owner
  CROSS JOIN (
    SELECT coalesce(json_agg(json_build_array(id, movie_id, rating_tenths,
      to_char(watched_on, 'YYYY-MM-DD'), floor(extract(epoch FROM created_at) * 1000), themes)
      ORDER BY position) FILTER (WHERE position IN (first_position, last_position)
        OR watched_on >= least(date_trunc('month', $5::date)::date, $5::date - 13)
          AND watched_on < (date_trunc('month', $5::date) + interval '1 month')::date), '[]') AS logs,
      count(*) FILTER (WHERE has_review)::int AS review_count
    FROM history
  ) compact_history
  WHERE owner.user_id = $1`;

// SQL 튜플 순서를 여기서 한 번만 풀어 취향 카드 계산에는 기존 영화·관람 타입을 사용한다.
const movieFields = movie.shape;
const tasteMovieSchema = z.tuple([
  movieFields.id, movieFields.title, movieFields.poster, movieFields.year, movieFields.genres,
  movieFields.rating, movieFields.director, movieFields.runtime, movieFields.source,
  movieFields.detailLoaded,
]).transform(([id, title, poster, year, genres, rating, director, runtime, source, detailLoaded]): ArchiveMovie => ({
  id, title, poster, year, genres, rating, director, runtime, source, detailLoaded,
  originalTitle: "", description: "",
}));

const logFields = archiveSchema.shape.logs.element.shape;
const discoveryLogSchema = z.tuple([
  logFields.id, logFields.movieId, z.int().min(0).max(50).nullable(),
  z.iso.date().nullable(), z.int().min(-8640000000000000).max(8640000000000000), logFields.themes,
]).transform(([id, movieId, ratingTenths, watchedOn, createdAtMs, themes]): PersonalArchive["logs"][number] => ({
  id, movieId, rating: ratingTenths === null ? null : ratingTenths / 10, watchedOn: watchedOn ?? "",
  createdAt: new Date(createdAtMs).toISOString(), themes, review: "", spoiler: false,
}));

const projectionSchema = z.object({
  revision: writeSchema.shape.revision,
  updatedAt: z.string(),
  catalog: z.array(z.union([tasteMovieSchema, movie])),
  watchlist: archiveSchema.shape.watchlist,
  logs: z.array(discoveryLogSchema),
  reviewCount: z.int().nonnegative(),
});

export async function readDiscoveryProjection(
  client: DatabaseClient,
  userId: string,
  timing: ServerTiming,
  today: string,
) {
  const { rows } = await timing.measure("db_query", () => client.query(READ_DISCOVERY_PROJECTION, [
    userId, reviewWhitespace, sampleIdsInDisplayOrder, WATCHED_MOVIES_PER_PAGE, today,
  ]));
  if (!rows.length) return null;
  const projection = timing.measureSync("validate", () => projectionSchema.safeParse(rows[0]));
  if (!projection.success) throw new ApiError(500, "ARCHIVE_INVALID", "저장된 기록을 읽지 못했습니다.");
  const { updatedAt, revision, catalog, logs, watchlist, reviewCount } = projection.data;
  return { updatedAt, snapshot: { revision, reviewCount, archive: { catalog, logs, watchlist } } };
}

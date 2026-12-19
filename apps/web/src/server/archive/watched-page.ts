import "server-only";
import { movies as sampleMovies } from "@/data/movies";
import { mergeMovieCatalog, normalizeMovie } from "@/lib/archive-movies";
import { getDatabasePool, type DatabasePool } from "@/server/db/pool";
import { ApiError, errorResponse } from "@/server/http/errors";
import { WATCHED_MOVIES_PER_PAGE } from "@/types/discovery";
import type { WatchedMoviesPage } from "@/types/watched-page";
import { movie as archiveMovieSchema } from "./schema";

const samplesById = new Map(sampleMovies.map(movie => [movie.id, normalizeMovie(movie)]));
const sampleSortOrder = JSON.stringify(sampleMovies.map(({ id, director }, position) => ({ id, director, position })));

// Rank IDs only. Fetch stored movie metadata for the requested page after search and clamping.
const READ_WATCHED_PAGE = `
  WITH matched_movies AS (
    SELECT m.movie_id,
      row_number() OVER (ORDER BY sample.position NULLS LAST, m.position, m.movie_id) AS row_number,
      count(*) OVER () AS total
    FROM scenelog.archive_movies m
    LEFT JOIN jsonb_to_recordset($5::jsonb) AS sample(id text, director text, position int)
      ON sample.id = m.movie_id
    WHERE m.user_id = $1 AND EXISTS (
      SELECT 1 FROM scenelog.viewing_logs l WHERE l.user_id = m.user_id AND l.movie_id = m.movie_id
    ) AND ($2 = '' OR strpos(lower(concat_ws(' ', m.metadata->>'title', m.metadata->>'originalTitle',
      CASE WHEN sample.id IS NOT NULL AND m.metadata->>'detailLoaded' = 'false' THEN sample.director
        ELSE m.metadata->>'director' END)), lower($2)) > 0)
  ), paged_movies AS (
    SELECT *, least($3::bigint, 1 + (total - 1) / $4::int) AS page
    FROM matched_movies
  )
  SELECT m.metadata || jsonb_build_object('description', '') AS metadata, p.total::float8 AS total, p.page::int AS page
  FROM paged_movies p
  JOIN scenelog.archive_movies m ON m.user_id = $1 AND m.movie_id = p.movie_id
  WHERE 1 + (p.row_number - 1) / $4::int = p.page
  ORDER BY p.row_number`;

type ReadWatchedPage = (userId: string, query: string, page: number) => Promise<WatchedMoviesPage>;

export function createWatchedPageReader(getPool: () => DatabasePool = getDatabasePool): ReadWatchedPage {
  return async (userId, query, page) => {
    const client = await getPool().connect();
    try {
      const { rows } = await client.query<{ metadata: unknown; total: number; page: number }>(
        READ_WATCHED_PAGE, [userId, query, page, WATCHED_MOVIES_PER_PAGE, sampleSortOrder],
      );
      const movies = rows.map(row => {
        const storedMovie = archiveMovieSchema.parse(row.metadata);
        const sample = samplesById.get(storedMovie.id);
        const movie = sample ? mergeMovieCatalog([sample], [storedMovie])[0] : storedMovie;
        return { ...movie, detailLoaded: false };
      });
      return { movies, totalResults: rows[0]?.total ?? 0, page: rows[0]?.page ?? 1 };
    } finally {
      client.release();
    }
  };
}

export function createWatchedPageHandler(
  authenticate: (request: Request) => Promise<{ id: string }>,
  readWatchedPage: ReadWatchedPage,
) {
  return async (request: Request) => {
    try {
      const user = await authenticate(request);
      const params = new URL(request.url).searchParams;
      const query = (params.get("q") ?? "").trim();
      const pageNumber = Number(params.get("page") ?? "1");
      if (!Number.isSafeInteger(pageNumber) || pageNumber < 1 || query.length > 100 || query.includes("\0")) {
        throw new ApiError(400, "INVALID_WATCHED_PAGE", "검색어나 페이지 번호를 확인해 주세요.");
      }
      const page = await readWatchedPage(user.id, query, pageNumber);
      return Response.json(page, { headers: { "Cache-Control": "private, no-store", Vary: "Authorization" } });
    } catch (error) {
      return errorResponse(error);
    }
  };
}

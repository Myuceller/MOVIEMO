import type { ArchiveMovie } from "@moviemo/types";
import type { FilmLog } from "@moviemo/domain";
import type { TasteInsight } from "@moviemo/domain/taste-insights";

export type RankMode = "liked" | "watched";

export function tasteCardFilms(
  insight: TasteInsight, mode: RankMode, latest: FilmLog[], catalog: ArchiveMovie[],
) {
  const genre = insight.rank?.[mode][0]?.name;
  if (!genre || genre === insight.rank?.liked[0]?.name) return insight.films;
  // 순위 기준을 바꾸면 1위 장르를 뒷받침하는 영화도 함께 바꾼다.
  const movies = new Map(catalog.map(movie => [movie.id, movie]));
  return latest.flatMap(log => {
    const movie = movies.get(log.movieId);
    return movie?.genres.includes(genre) && log.rating !== null ? [{ movie, log }] : [];
  }).sort((left, right) => (right.log.rating ?? 0) - (left.log.rating ?? 0)
    || right.log.createdAt.localeCompare(left.log.createdAt));
}

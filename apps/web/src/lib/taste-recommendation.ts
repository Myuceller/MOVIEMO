import type { TasteCardDetail } from "./taste-card-details";
import { TMDB_MOVIE_GENRES } from "./tmdb-genres";
import type { Movie } from "@/types/movie";

/** 한 번에 보여주는 추천 영화 수. */
export const RECOMMENDATION_COUNT = 3;

export interface RecommendationGenre {
  name: string;
  tmdbGenreId: number;
  /** 이 장르에 준 내 평균 별점. 알 수 없으면 null입니다. */
  myAverage: number | null;
}

export interface RecommendedMovie {
  movie: Movie;
  genre: RecommendationGenre;
}

const genreIdByName = new Map(TMDB_MOVIE_GENRES.map(genre => [genre.name, genre.id]));

/**
 * 취향 카드에서 추천의 근거가 될 장르를 좋아하는 순서대로 고른다.
 * 장르 순위 카드가 있으면 그 순서를, 없으면 최애 장르 카드 하나를 쓴다.
 */
export function findRecommendationGenres(insights: readonly TasteCardDetail[] | undefined): RecommendationGenre[] {
  if (!insights) return [];
  const rankInsight = insights.find(insight => insight.id === "rank");
  const favouriteInsight = insights.find(insight => insight.id === "like");
  const candidates: { name: string; myAverage: number | null }[] = rankInsight?.rank
    ? rankInsight.rank.liked.map(row => ({ name: row.name, myAverage: row.average }))
    : [];
  if (favouriteInsight && !candidates.some(candidate => candidate.name === favouriteInsight.name)) {
    const average = Number(favouriteInsight.big);
    const hasAverage = favouriteInsight.big.trim() !== "" && Number.isFinite(average);
    candidates.unshift({ name: favouriteInsight.name, myAverage: hasAverage ? average : null });
  }

  const genres: RecommendationGenre[] = [];
  for (const candidate of candidates) {
    const tmdbGenreId = genreIdByName.get(candidate.name);
    if (tmdbGenreId === undefined) continue;
    genres.push({ name: candidate.name, tmdbGenreId, myAverage: candidate.myAverage });
  }
  return genres;
}

/**
 * 장르별 인기 영화 목록에서 이미 기록한 영화를 빼고, 외부 평점이 높은 순서로 추천을 고른다.
 * 같은 영화가 여러 장르에 나오면 더 좋아하는 장르의 추천으로 한 번만 보여준다.
 */
export function pickRecommendedMovies({ moviesByGenre, watchedMovieIds, shownMovieIds, count = RECOMMENDATION_COUNT }: {
  moviesByGenre: readonly { genre: RecommendationGenre; movies: readonly Movie[] }[];
  watchedMovieIds: ReadonlySet<string>;
  /** 이전에 보여준 추천. "다른 영화 추천"을 눌렀을 때 같은 영화가 다시 나오지 않게 한다. */
  shownMovieIds?: ReadonlySet<string>;
  count?: number;
}): RecommendedMovie[] {
  const pickedMovieIds = new Set<string>();
  const candidates: (RecommendedMovie & { genreOrder: number })[] = [];
  moviesByGenre.forEach(({ genre, movies }, genreOrder) => {
    for (const movie of movies) {
      const isExcluded = watchedMovieIds.has(movie.id) || shownMovieIds?.has(movie.id) || pickedMovieIds.has(movie.id);
      if (isExcluded || !movie.poster) continue;
      pickedMovieIds.add(movie.id);
      candidates.push({ movie, genre, genreOrder });
    }
  });

  // 각 장르에서 한 편씩 번갈아 골라 한 장르로만 채워지지 않게 한다.
  const queues = moviesByGenre.map((_, genreOrder) => candidates
    .filter(candidate => candidate.genreOrder === genreOrder)
    .sort((a, b) => (b.movie.rating ?? 0) - (a.movie.rating ?? 0)));
  const picked: RecommendedMovie[] = [];
  while (picked.length < count && queues.some(queue => queue.length > 0)) {
    for (const queue of queues) {
      const next = queue.shift();
      if (!next || picked.length >= count) continue;
      picked.push({ movie: next.movie, genre: next.genre });
    }
  }
  return picked;
}

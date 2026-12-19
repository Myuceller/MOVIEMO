import type { TasteCardDetail } from "./taste-card-details";
import { TMDB_MOVIE_GENRES } from "./tmdb-genres";

export interface RecommendationGenre {
  name: string;
  tmdbGenreId: number;
  /** 이 장르에 준 내 평균 별점. 알 수 없으면 null입니다. */
  myAverage: number | null;
}

const genreIdByName = new Map(TMDB_MOVIE_GENRES.map(genre => [genre.name, genre.id]));

/**
 * 생각 말풍선을 띄울지 정하는 데 쓴다. 취향 카드에서 좋아하는 장르를 좋아하는 순서대로 고른다.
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

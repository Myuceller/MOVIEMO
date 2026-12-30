import type { ArchiveMovie, ArchiveResponse, PersonalArchive } from "@moviemo/types";

interface PreviewCard {
  label: string;
  title: string;
  lines: string[];
}

// /api/archive/discovery는 리스트 둘러보기의 DiscoveryOverview와 별도 응답이다.
export interface ArchiveOverview {
  revision: number;
  watchedRatings: [movieId: string, rating: number | null][];
  watchlistIds: string[];
  firstWatchedMovies: ArchiveMovie[];
  hero: {
    cards: PreviewCard[];
    englishCards?: PreviewCard[];
    insights?: { id: string }[];
    ratedCount: number;
    ratedFilms?: { id: string; title: string; rating: number; genres: string[] }[];
    monthlyCount: number;
    monthPosters: { id: string; poster: string }[];
  };
}

export const watchedPageSize = 15;

// 저장은 성공하고 다음 요약 요청만 실패할 수 있다. 확정된 기록과 찜을 먼저 반영하되
// 서버의 카드와 월별 집계를 다시 받아야 하므로 이전 요약의 버전은 바꾸지 않는다.
export function reflectSavedMovie(overview: ArchiveOverview, archive: PersonalArchive, recordedMovieId?: string): ArchiveOverview {
  const updated = { ...overview, watchlistIds: archive.watchlist };
  if (!recordedMovieId) return updated;
  const movie = archive.catalog.find(item => item.id === recordedMovieId);
  const latest = archive.logs.filter(entry => entry.movieId === recordedMovieId)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0];
  const ratings = new Map(overview.watchedRatings);
  const firstPage = new Map(overview.firstWatchedMovies.map(item => [item.id, item]));
  if (latest && movie) {
    ratings.set(recordedMovieId, latest.rating);
    firstPage.set(recordedMovieId, movie);
  } else {
    ratings.delete(recordedMovieId);
    firstPage.delete(recordedMovieId);
  }
  return {
    ...updated,
    watchedRatings: [...ratings],
    firstWatchedMovies: [...firstPage.values()].slice(0, watchedPageSize),
    hero: { ...overview.hero, ratedCount: [...ratings.values()].filter(value => value !== null).length },
  };
}

export function validOverview(result: ArchiveOverview) {
  const hero = result?.hero;
  return Number.isSafeInteger(result?.revision) && result.revision >= 0
    && Array.isArray(result.watchedRatings)
    && result.watchedRatings.every(pair => Array.isArray(pair) && typeof pair[0] === "string"
      && (pair[1] === null || Number.isFinite(pair[1])))
    && Array.isArray(result.watchlistIds) && Array.isArray(result.firstWatchedMovies)
    && Number.isSafeInteger(hero?.ratedCount) && Number.isSafeInteger(hero?.monthlyCount)
    && Array.isArray(hero?.monthPosters) && Array.isArray(hero.cards)
    && (hero.englishCards === undefined
      || (Array.isArray(hero.englishCards) && hero.englishCards.length === hero.cards.length))
    && (!hero.cards.length || (Array.isArray(hero.insights) && hero.insights.length === hero.cards.length));
}

export function validArchive(result: ArchiveResponse) {
  return Number.isSafeInteger(result?.revision) && result.revision >= 0 && Array.isArray(result.archive?.logs)
    && Array.isArray(result.archive.catalog) && Array.isArray(result.archive.watchlist);
}

export function averageRating(ratings: ArchiveOverview["watchedRatings"]) {
  let count = 0;
  let sum = 0;
  for (const [, score] of ratings) {
    if (score === null) continue;
    count++;
    sum += score;
  }
  return count ? sum / count : null;
}

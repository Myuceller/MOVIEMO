import type { ArchiveMovie } from "@/lib/archive-movies";
import { ratingToTier, type FilmLog } from "@/lib/scene-store";
import { defaultTierListRanks, type TierListContent } from "@/types/tier-list";

/** Snapshot the current personal ratings only when the default board is first created. */
export function createDefaultTierListContent(movies: ArchiveMovie[], logs: FilmLog[]): TierListContent {
  const moviesById = new Map(movies.map((movie) => [movie.id, movie]));
  return {
    title: "내 별점 티어표",
    visibility: "private",
    ranks: defaultTierListRanks.map((rank) => ({ ...rank })),
    items: logs.flatMap((log) => {
      const movie = moviesById.get(log.movieId);
      if (!movie || (log.rating === null && !log.tier)) return [];
      return [{ movie, rankId: log.tier ?? ratingToTier(log.rating) }];
    }),
  };
}

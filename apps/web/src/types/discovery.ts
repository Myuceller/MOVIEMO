import type { ArchiveMovie } from "@/lib/archive-movies";
import type { FigureCard } from "@/lib/figure-cards";
import type { EarlyRating } from "@/lib/early-ratings";
import type { TasteCardDetail } from "@/lib/taste-card-details";

export const WATCHED_MOVIES_PER_PAGE = 15;

export type DiscoveryHero = {
  cards: FigureCard[];
  insights?: TasteCardDetail[];
  ratedCount: number;
  /** Only present while there are no taste cards yet. */
  ratedFilms?: EarlyRating[];
  monthlyCount: number;
  monthPosters: { id: string; poster: string }[];
};

export type DiscoveryOverview = {
  revision: number;
  watchedRatings: [movieId: string, rating: number | null][];
  watchlistIds: string[];
  reviewCount: number;
  hero: DiscoveryHero;
  firstWatchedMovies: ArchiveMovie[];
};

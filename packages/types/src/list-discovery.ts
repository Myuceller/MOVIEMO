import type { FilmListItem, FilmListPoster } from "./film-list";

export interface AwardSeries {
  name: string;
  primaryId: string;
  competitionLabel: "후보작" | "경쟁작";
  categories: { id: string; label: string; itemCount: number }[];
}

export interface DiscoveryList {
  id: string;
  kind: "award" | "director" | "member";
  title: string;
  description: string;
  ownerName: string;
  itemCount: number;
  posters: FilmListPoster[];
  watchedCount: number;
  likedCount: number;
  saved: boolean;
  award?: AwardSeries;
}

export interface CompetitionMovie {
  movieId: string | null;
  title: string;
  year?: number | null;
  posterPath: string | null;
  won?: boolean;
  secondPart?: CompetitionMovie;
}

export interface AwardCompetition {
  source: string;
  items: CompetitionMovie[];
}

export interface DiscoverySourceItem extends FilmListItem {
  awardYear?: number;
  competitionKey?: string;
  awardEdition?: number;
}

export interface DiscoveryListItem extends DiscoverySourceItem {
  watched: boolean;
  rating: number | null;
}

export interface UnlinkedWinner {
  title: string;
  awardYear: number;
  source: string;
}

export interface DiscoveryListDetail extends DiscoveryList {
  ownerId?: string;
  unlinkedWinners?: UnlinkedWinner[];
  items: DiscoveryListItem[];
}

export interface DiscoveryOverview {
  curated: DiscoveryList[];
  members: DiscoveryList[];
  saved: DiscoveryList[];
  recommended: DiscoveryList[];
  membersUnavailable?: boolean;
}

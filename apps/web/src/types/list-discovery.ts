import type { FilmListItem, FilmListPoster } from "./film-list";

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
}

export interface CompetitionMovie {
  movieId: string | null;
  title: string;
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

export interface DiscoveryListDetail extends DiscoveryList {
  ownerId?: string;
  items: DiscoveryListItem[];
}

export interface DiscoveryOverview {
  curated: DiscoveryList[];
  members: DiscoveryList[];
  saved: DiscoveryList[];
  recommended: DiscoveryList[];
  membersUnavailable?: boolean;
}

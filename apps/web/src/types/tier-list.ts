import type { ArchiveMovie } from "@/lib/archive-movies";
import type { ListVisibility } from "@/types/film-list";

export type TierListRank = { id: string; name: string };
export type TierListItem = { movie: ArchiveMovie; rankId: string | null };
export type TierListContent = {
  title: string;
  visibility: ListVisibility;
  ranks: TierListRank[];
  items: TierListItem[];
};
export type TierList = TierListContent & {
  id: string;
  ownerId: string;
  ownerName: string;
  isDefault: boolean;
  revision: number;
  updatedAt: string;
};
export type TierListSummary = Pick<TierList, "id" | "isDefault" | "title" | "visibility" | "ranks" | "revision"> & {
  movieCount: number;
};
export const defaultTierListRanks: TierListRank[] = ["S", "A", "B", "C", "D", "E", "F"].map((name) => ({ id: name, name }));

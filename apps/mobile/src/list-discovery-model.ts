import type { ArchiveLog, DiscoveryListItem, DiscoveryOverview, FilmList, TierList } from "@moviemo/types";
import { requestJson } from "./native-api";

export const discoveryPath = "/api/list-discovery";

export function listPath(listId: string) {
  return discoveryPath + "/" + encodeURIComponent(listId);
}

export function competitionPath(listId: string, edition: string) {
  return listPath(listId) + "/competitions/" + encodeURIComponent(edition);
}

export function canManageExposure(board: FilmList | TierList, userId?: string): board is FilmList {
  return "description" in board
    && board.ownerId === userId
    && board.visibility === "public"
    && board.items.length > 0;
}

export function fetchListExposure(origin: string, token: string, listId: string, signal: AbortSignal) {
  return requestJson<{ listed: boolean }>(origin, listPath(listId) + "/exposure", token, { signal });
}

export function setListExposure(
  origin: string,
  token: string,
  listId: string,
  exposure: { listed: boolean; revision: number },
) {
  return requestJson<{ listed: boolean }>(origin, listPath(listId) + "/exposure", token, {
    method: "PUT",
    body: exposure,
  });
}

export type ListSection = "award" | "director" | "members" | "saved" | "recommended";

export function listsForSection(overview: DiscoveryOverview, section: ListSection) {
  if (section === "award" || section === "director") {
    return overview.curated.filter(list => list.kind === section);
  }
  return overview[section];
}

// 기기 기록은 공개 목록 조회에 전송하지 않고, 상세 화면에서만 합친다.
export function withDeviceViewings(items: DiscoveryListItem[], logs: ArchiveLog[]) {
  const latestByMovieId = new Map<string, ArchiveLog>();
  for (const log of logs) {
    const previous = latestByMovieId.get(log.movieId);
    if (!previous || previous.createdAt <= log.createdAt) {
      latestByMovieId.set(log.movieId, log);
    }
  }
  return items.map(item => {
    const latest = latestByMovieId.get(item.movie.id);
    return { ...item, watched: !!latest, rating: latest?.rating ?? null };
  });
}

export type ViewingFilter = "all" | "watched" | "unseen";

export function filterByViewing(items: DiscoveryListItem[], filter: ViewingFilter) {
  if (filter === "all") return items;
  return items.filter(item => item.watched === (filter === "watched"));
}

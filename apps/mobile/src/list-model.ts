import { ratingToTier } from "@moviemo/domain";
import {
  defaultTierListRanks, type ArchiveMovie, type FilmList, type FilmListContent,
  type ListVisibility, type TierList, type TierListContent, type TierListRank,
  type PersonalArchive,
} from "@moviemo/types";
import { collectionRows } from "./archive/model";

export type ListKind = "lists" | "tier-lists";
export type SavedBoard = FilmList | TierList;
export interface BoardEntry {
  movie: ArchiveMovie;
  note: string;
  rankId: string | null;
}

export interface BoardDraft {
  title: string;
  description: string;
  visibility: ListVisibility;
  ranks: TierListRank[];
  items: BoardEntry[];
}

export function makeDraft(list?: SavedBoard): BoardDraft {
  return {
    title: list?.title ?? "",
    description: list && "description" in list ? list.description : "",
    visibility: list?.visibility ?? "private",
    ranks: list && "ranks" in list ? list.ranks : defaultTierListRanks,
    items: list?.items.map(item => ({
      movie: item.movie,
      note: "note" in item ? item.note : "",
      rankId: "rankId" in item ? item.rankId : null,
    })) ?? [],
  };
}

// 각 서버가 허용한 필드만 보낸다. 영화 메모와 티어 배치는 서로 다른 데이터다.
export function listContent(kind: ListKind, draft: BoardDraft): FilmListContent | TierListContent {
  const title = draft.title.trim();
  const visibility = draft.visibility;
  if (kind === "lists") {
    const items = draft.items.map(({ movie, note }) => ({ movie, note }));
    return { title, visibility, description: draft.description, items };
  }
  const items = draft.items.map(({ movie, rankId }) => ({ movie, rankId }));
  return { title, visibility, ranks: draft.ranks, items };
}

export function defaultBoard(archive: PersonalArchive): TierListContent {
  const items = collectionRows(archive, "rating", false).flatMap(({ movie, log }) => {
    if (!log || (log.rating === null && !log.tier)) return [];
    return [{ movie, rankId: log.tier ?? ratingToTier(log.rating) }];
  });
  return { title: "나의 영화 티어표", visibility: "private", ranks: defaultTierListRanks, items };
}

export function makeGuestTier(archive: PersonalArchive): BoardDraft {
  const tier = defaultBoard(archive);
  return {
    ...tier,
    description: "",
    items: tier.items.map(item => ({ ...item, note: "" })),
  };
}

export function removeRank(board: BoardDraft, id: string) {
  if (board.ranks.length <= 1) return board;
  return {
    ...board,
    ranks: board.ranks.filter(rank => rank.id !== id),
    items: board.items.map(item => item.rankId === id ? { ...item, rankId: null } : item),
  };
}

export function reorder<T>(items: T[], index: number, offset: number) {
  const target = index + offset;
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return items;
  const next = [...items];
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item);
  return next;
}

export function getRankPosition(items: BoardEntry[], selected: BoardEntry) {
  const peers = items.filter(item => item.rankId === selected.rankId);
  return { index: peers.indexOf(selected), count: peers.length };
}

// 저장 순서에 다른 등급 영화가 끼어 있어도 화면에 보이는 같은 등급 안에서만 교환한다.
export function moveWithinRank(items: BoardEntry[], selected: BoardEntry, step: -1 | 1) {
  const index = items.indexOf(selected);
  if (index < 0) return items;
  for (let next = index + step; next >= 0 && next < items.length; next += step) {
    if (items[next].rankId !== selected.rankId) continue;
    const reordered = items.slice();
    reordered[index] = items[next];
    reordered[next] = selected;
    return reordered;
  }
  return items;
}

export function appendBoardMovies(items: BoardEntry[], movies: ArchiveMovie[], rankId: string | null) {
  const included = new Set(items.map(item => item.movie.id));
  const additions: BoardEntry[] = [];
  for (const movie of movies) {
    if (included.has(movie.id)) continue;
    included.add(movie.id);
    additions.push({ movie, note: "", rankId });
  }
  return additions.length ? items.concat(additions) : items;
}

export function watchedPercentage(watched: number, total: number) {
  if (watched <= 0 || total <= 0) return 0;
  if (watched >= total) return 100;
  return Math.min(99, Math.max(1, Math.round(100 * watched / total)));
}

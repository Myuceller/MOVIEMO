import { getTranslator, type Translator } from "@moviemo/i18n";
import type { ArchiveLog, DiscoveryList, DiscoveryListItem, DiscoveryOverview, FilmList, TierList } from "@moviemo/types";
import { requestJson } from "./native-api";
import { listPreview, watchedPercent } from "./discovery-model";

export const discoveryPath = "/api/list-discovery";

export async function fetchListPreview(origin: string, token: string | undefined, signal: AbortSignal) {
  // 미리보기 쿼리를 모르는 구버전 서버가 전체 목록을 돌려줘도 재요청하지 않는다.
  const payload = await requestJson<{ lists: DiscoveryList[] } | DiscoveryOverview>(
    origin, discoveryPath + "?view=preview", token, { signal },
  );
  return "lists" in payload ? payload.lists : listPreview(payload);
}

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
export type BrowserSection = ListSection | "all" | "mine";

interface ListViewer {
  userId: string | null;
  isMember: boolean;
}

export function listSectionNeedsAccount(viewer: ListViewer, section: BrowserSection) {
  if (section === "recommended") return !viewer.userId;
  return !viewer.isMember && (section === "mine" || section === "saved");
}

export function getListProgress(viewer: ListViewer, list: DiscoveryList) {
  // 기기 기록은 서버로 보내지 않으므로 목록의 0편을 실제 관람 수로 표시하지 않는다.
  if (!viewer.userId) return null;
  return {
    watchedCount: list.watchedCount,
    percentage: watchedPercent(list.watchedCount, list.itemCount),
  };
}

export function listsForSection(overview: DiscoveryOverview, section: ListSection) {
  if (section === "award" || section === "director") {
    return overview.curated.filter(list => list.kind === section);
  }
  return overview[section];
}

export type DirectoryEntry = DiscoveryList | { kind: "category"; id: string; title: string; itemCount: number };

function searchKey(value: string) {
  // 영문 악센트를 지우고 한글 자모는 다시 합친다.
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC")
    .toLowerCase().replace(/[\s-]+/g, "");
}

export function discoveryListTitle(list: DiscoveryList, t: Translator) {
  if (list.kind === "member") return list.title;
  if (list.award && list.id !== list.award.primaryId) {
    const category = list.award.categories.find(item => item.id === list.id);
    if (category) return t(list.award.name) + " " + t(category.label);
  }
  return t(list.title);
}

export function directoryGroups(
  overview: DiscoveryOverview,
  section: ListSection | "all",
  search: string,
  t: Translator = getTranslator("ko"),
) {
  const query = searchKey(search);
  function matches(list: DiscoveryList) {
    if (!query || searchKey(list.title).includes(query)) return true;
    if (list.kind === "member") return false;
    if (searchKey(discoveryListTitle(list, t)).includes(query)) return true;
    if (list.award && [list.award.name, t(list.award.name)].some(name => searchKey(name).includes(query))) return true;
    return searchKey(list.id).includes(query);
  }

  const groups: { title: string; data: DirectoryEntry[] }[] = [];
  function add(title: string, data: DirectoryEntry[]) {
    if (data.length) groups.push({ title, data });
  }
  if (section === "saved" || section === "recommended") {
    add(section === "saved" ? t("저장한 리스트") : t("내가 좋아한 영화가 담긴 리스트"), overview[section].filter(matches));
    return groups;
  }
  if (section === "all" || section === "award") {
    const awards = listsForSection(overview, "award");
    const matchingAwards = awards.filter(matches);
    if (query) {
      const categories: DirectoryEntry[] = [];
      for (const list of awards) {
        if (!list.award || matches(list)) continue;
        for (const { id, label, itemCount } of list.award.categories) {
          const title = t(list.award.name) + " " + t(label);
          const originalTitle = list.award.name + " " + label;
          if (searchKey(title).includes(query) || searchKey(originalTitle).includes(query)) {
            categories.push({ kind: "category", id, title, itemCount });
          }
        }
      }
      add(t("시상 부문"), categories);
    }
    add(t("영화 시상식"), matchingAwards.filter(list => list.award?.competitionLabel !== "경쟁작"));
    add(t("영화제"), matchingAwards.filter(list => list.award?.competitionLabel === "경쟁작"));
  }
  if (section === "all" || section === "director") {
    add(t("감독별 장편 영화"), listsForSection(overview, "director").filter(matches));
  }
  if (section === "all" || section === "members") add(t("회원 리스트"), overview.members.filter(matches));
  return groups;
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

export interface ListViewOptions {
  filter: ViewingFilter;
  decade: number;
  order: "original" | "year" | "rating";
  layout: "row" | "poster";
  page: number;
}

function movieDecade(item: DiscoveryListItem) {
  const year = item.awardYear ?? item.movie.year;
  return year ? Math.floor(year / 10) * 10 : 0;
}

const moviesPerPage = 12;

export function discoveryMoviePage(items: DiscoveryListItem[], options: ListViewOptions) {
  const watched = items.filter(item => item.watched).length;
  const decades = Array.from(new Set(items.map(movieDecade).filter(Boolean))).sort((a, b) => b - a);
  const visible = filterByViewing(items, options.filter).filter(item =>
    !options.decade || movieDecade(item) === options.decade);
  if (options.order === "year") visible.sort((a, b) => (b.movie.year ?? 0) - (a.movie.year ?? 0));
  if (options.order === "rating") visible.sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1));
  const totalPages = Math.max(1, Math.ceil(visible.length / moviesPerPage));
  const page = Math.max(1, Math.min(totalPages, options.page));
  const start = (page - 1) * moviesPerPage;
  return {
    watched, decades, page, totalPages, matchingCount: visible.length,
    pageItems: visible.slice(start, start + moviesPerPage),
  };
}

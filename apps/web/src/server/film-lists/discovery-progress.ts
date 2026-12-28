import "server-only";
import type { DiscoveryList, DiscoveryListDetail, DiscoveryOverview, DiscoverySourceItem } from "@/types/list-discovery";

const COVER_COUNT = 4;
const LIKED_RATING = 4;
const MIN_LIKED_COUNT = 2;
const RECOMMENDATION_COUNT = 3;

type ListInfo = Pick<DiscoveryList, "id" | "kind" | "ownerName" | "title" | "description" | "award">;
export interface DiscoverySource extends ListInfo {
  ownerId?: string;
  unlinkedWinners?: DiscoveryListDetail["unlinkedWinners"];
  items: DiscoverySourceItem[];
}

export interface DiscoveryPreview extends ListInfo {
  movieIds: string[];
  posters: DiscoveryList["posters"];
}

export interface ViewerProgress {
  // 키가 있고 값이 null인 경우는 관람했지만 별점은 남기지 않은 영화다.
  ratings: Map<string, number | null>;
  savedIds: Set<string>;
}

export function previewSource(list: DiscoverySource): DiscoveryPreview {
  const { items, ...info } = list;
  return {
    ...info,
    movieIds: items.map(item => item.movie.id),
    posters: items.slice(0, COVER_COUNT).map(({ movie }) => ({
      id: movie.id,
      title: movie.title,
      poster: movie.poster,
    })),
  };
}

function summarize(list: DiscoveryPreview, viewer: ViewerProgress): DiscoveryList {
  let watchedCount = 0;
  let likedCount = 0;
  for (const movieId of list.movieIds) {
    if (viewer.ratings.has(movieId)) watchedCount += 1;
    if ((viewer.ratings.get(movieId) ?? 0) >= LIKED_RATING) likedCount += 1;
  }
  return {
    id: list.id,
    kind: list.kind,
    ownerName: list.ownerName,
    title: list.title,
    description: list.description,
    award: list.award,
    itemCount: list.movieIds.length,
    posters: list.posters,
    watchedCount,
    likedCount,
    saved: viewer.savedIds.has(list.id),
  };
}

export function discoveryDetail(
  list: DiscoverySource,
  viewer: ViewerProgress,
): DiscoveryListDetail {
  return {
    ...summarize(previewSource(list), viewer),
    ...(list.ownerId && { ownerId: list.ownerId }),
    unlinkedWinners: list.unlinkedWinners,
    items: list.items.map(item => ({
      ...item,
      watched: viewer.ratings.has(item.movie.id),
      rating: viewer.ratings.get(item.movie.id) ?? null,
    })),
  };
}

function shouldRecommend(list: DiscoveryList) {
  return !list.saved && list.likedCount >= MIN_LIKED_COUNT && list.watchedCount < list.itemCount;
}

export function discoveryOverview(
  curatedPreviews: DiscoveryPreview[],
  memberPreviews: (DiscoveryPreview & { recent: boolean })[],
  viewer: ViewerProgress,
): DiscoveryOverview {
  // 둘러보기에는 대표 부문만 노출하고 개별 부문은 저장한 순서대로 따로 보여 준다.
  const curated: DiscoveryList[] = [];
  const byId = new Map<string, DiscoveryList>();
  for (const preview of curatedPreviews) {
    const isCategory = preview.award && preview.award.primaryId !== preview.id;
    if (isCategory && !viewer.savedIds.has(preview.id)) continue;
    const list = summarize(preview, viewer);
    byId.set(list.id, list);
    if (!isCategory) curated.push(list);
  }
  const members: DiscoveryList[] = [];
  for (const preview of memberPreviews) {
    const summary = summarize(preview, viewer);
    byId.set(summary.id, summary);
    if (preview.recent) members.push(summary);
  }
  const saved: DiscoveryList[] = [];
  // 저장순은 그대로 유지하되 현재 열람 권한이 없는 목록은 제외한다.
  for (const listId of viewer.savedIds) {
    const list = byId.get(listId);
    if (list) saved.push(list);
  }
  const recommended = [...curated, ...members]
    .filter(shouldRecommend)
    .sort((left, right) => right.likedCount - left.likedCount)
    .slice(0, RECOMMENDATION_COUNT);
  return { curated, members, saved, recommended };
}

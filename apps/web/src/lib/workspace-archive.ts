import { isFriendsLocation } from "./group-navigation";
import { readListLocation } from "./list-navigation";

export function getWorkspaceArchiveMode(url: URL): "none" | "overview" | "full" {
  if (url.searchParams.has("movie")) return "full";
  if (isFriendsLocation(url.hash)) return "none";
  const list = readListLocation(url.hash, url.pathname);
  // 상세는 내 찜과 별점 요약만 사용한다. 저장한 리스트 탭의 컬렉션 통계는 전체 기록을 사용한다.
  if (list?.listId) return "overview";
  if (list && !list.saved) return "none";
  if (!url.hash || url.hash === "#discover") return "overview";
  return "full";
}

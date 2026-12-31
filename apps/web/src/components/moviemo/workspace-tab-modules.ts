import { readListLocation } from "@/lib/list-navigation";
import type { DiscoveryListDetail } from "@/types/list-discovery";
import { readView } from "./workspace-navigation";

export const hasSavedSession = typeof document !== "undefined" && !!document.querySelector("script[data-saved-session]");
// 탭을 옮겨도 로딩 화면은 처음 받은 본문 모듈을 재사용한다.
const startsOnMemberDiscovery = hasSavedSession && (!location.hash || location.hash === "#discover");
type WorkspaceModule = typeof import("./cloud-workspace") & Pick<EntryTab, "TasteHero">;

export function loadWorkspaceModule(): Promise<WorkspaceModule> {
  return startsOnMemberDiscovery ? import("./member-discovery") : import("./cloud-workspace");
}
export const loadMemberModule = () => import("./workspace-member");
export const loadFriendsTab = () => import("@/components/social/friends-tab");
export const loadListDiscovery = () => import("./list-discovery");
export const loadGuestTasteHero = () => import("./taste-hero-frame");
export const loadTasteHero = () => import("./taste-hero");
export const loadPublicCommunity = () => import("@/components/public/public-community");
export const loadPrintRoom = () => import("./print-room");
export const loadCollectionViews = () => import("./collection-views");

// 해시는 서버에 전달되지 않는다. 본문이 준비되기 전에 주소가 가리키는 탭의 코드만 함께 받는다.
function loadEntryTab() {
  if (readListLocation(location.hash, location.pathname)) return loadListDiscovery();
  switch (readView()) {
    case "discover":
      if (startsOnMemberDiscovery) return;
      return hasSavedSession ? loadTasteHero() : loadGuestTasteHero();
    case "friends":
      return hasSavedSession ? loadFriendsTab() : loadPublicCommunity();
    case "print":
      return loadPrintRoom();
    case "collection": {
      const tab = new URLSearchParams(location.search).get("collection");
      if (!tab || tab === "vhs") return loadCollectionViews();
      break;
    }
  }
}

export interface EntryTab {
  initialList?: DiscoveryListDetail;
  ListDetail?: typeof import("./list-discovery-detail").ListDetail;
  GuestTasteHero?: typeof import("./taste-hero-frame").GuestTasteHero;
  TasteHero?: typeof import("./taste-hero").TasteHero;
  FriendsTab?: typeof import("@/components/social/friends-tab").FriendsTab;
  PublicCommunity?: typeof import("@/components/public/public-community").PublicCommunity;
  PrintRoom?: typeof import("./print-room").PrintRoom;
  VhsArchive?: typeof import("./collection-views").VhsArchive;
  ListDiscovery?: typeof import("./list-discovery").ListDiscovery;
}

export async function loadWorkspace() {
  let entryTab: EntryTab = {};
  // 이미 받은 화면은 다시 로딩 UI를 거치지 않는다. 느리거나 실패한 탭은 기존 지연 로더가 처리한다.
  void loadEntryTab()?.then(module => {
    entryTab = module;
  }).catch(() => undefined);
  const { Workspace, TasteHero } = await loadWorkspaceModule();
  if (TasteHero) entryTab = { ...entryTab, TasteHero };
  return { Workspace, entryTab };
}

import { readListLocation } from "@/lib/list-navigation";
import { readView } from "./workspace-navigation";

// 첫 진입과 실제 렌더가 같은 import를 써야 번들러가 탭 코드를 중복해서 묶지 않는다.
export const loadWorkspaceModule = () => import("./cloud-workspace");
export const loadMemberModule = () => import("./workspace-member");
export const loadListDiscovery = () => import("./list-discovery");
export const loadGuestTasteHero = () => import("./taste-hero-frame");
export const loadTasteHero = () => import("./taste-hero");
export const loadPublicCommunity = () => import("@/components/public/public-community");
export const loadPrintRoom = () => import("./print-room");
export const loadCollectionViews = () => import("./collection-views");

// 해시는 서버에 전달되지 않는다. 본문이 준비되기 전에 주소가 가리키는 탭의 코드만 함께 받는다.
function loadEntryTab(hasSavedSession: boolean) {
  if (readListLocation(location.hash)) return loadListDiscovery();
  switch (readView()) {
    case "discover":
      return hasSavedSession ? loadTasteHero() : loadGuestTasteHero();
    case "friends":
      // 회원용 메뉴는 개인 기록 코드와 함께 받는다.
      if (!hasSavedSession) return loadPublicCommunity();
      break;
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
  MemberWorkspace?: typeof import("./workspace-member").MemberWorkspace;
  GuestTasteHero?: typeof import("./taste-hero-frame").GuestTasteHero;
  TasteHero?: typeof import("./taste-hero").TasteHero;
  PublicCommunity?: typeof import("@/components/public/public-community").PublicCommunity;
  PrintRoom?: typeof import("./print-room").PrintRoom;
  VhsArchive?: typeof import("./collection-views").VhsArchive;
  ListBrowser?: typeof import("./list-discovery").ListBrowser;
}

export async function loadWorkspace({ hasSavedSession = false } = {}) {
  let entryTab: EntryTab = {};
  // 이미 받은 화면은 다시 로딩 UI를 거치지 않는다. 느리거나 실패한 탭은 기존 지연 로더가 처리한다.
  void loadEntryTab(hasSavedSession)?.then(module => {
    entryTab = module;
  }).catch(() => undefined);
  // 회원 화면도 미리 받은 모듈을 바로 렌더링한다. 개인 정보 조회는 인증이 끝나야 시작한다.
  let memberWorkspace: EntryTab["MemberWorkspace"];
  if (hasSavedSession) {
    void loadMemberModule().then(module => {
      memberWorkspace = module.MemberWorkspace;
    }).catch(() => undefined);
  }
  const { Workspace } = await loadWorkspaceModule();
  return { Workspace, entryTab: { ...entryTab, MemberWorkspace: memberWorkspace } };
}

import { defineMessage } from "@moviemo/i18n";
import { CalendarDays, ChartPie, Compass, LibraryBig, Users } from "lucide-react";
import { isFriendsLocation, navigateToHash, subscribeToLocation } from "@/lib/group-navigation";
import { readListLocation } from "@/lib/list-navigation";
import { getActionScrollBehavior } from "@/lib/scroll-behavior";
import type { MouseEvent } from "react";

export const workspaceViews = [
  { id: "discover", label: defineMessage("발견"), short: defineMessage("발견"), icon: Compass },
  { id: "diary", label: defineMessage("관람일지"), short: defineMessage("일지"), icon: CalendarDays },
  { id: "collection", label: defineMessage("컬렉션"), short: defineMessage("컬렉션"), icon: LibraryBig },
  { id: "themes", label: defineMessage("테마별 취향"), short: defineMessage("취향"), icon: ChartPie },
  { id: "friends", label: defineMessage("친구들"), short: defineMessage("친구"), icon: Users },
] as const;

export type View = (typeof workspaceViews)[number]["id"] | "print";

const subviewChange = "moviemo:subview-change";

// 링크 자체는 새 탭에서도 동작한다. 같은 탭에서는 검색어와 시상 부문 필터를 유지한다.
export function followListLink(event: MouseEvent<HTMLAnchorElement>) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.currentTarget;
  if (link.getAttribute("href")?.startsWith("#")) return;
  event.preventDefault();
  if (link.href === window.location.href) return;
  window.history.pushState(null, "", link.href);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

export function subscribeWorkspaceUrl(listener: () => void) {
  const unsubscribe = subscribeToLocation(listener);
  window.addEventListener(subviewChange, listener);
  return () => {
    unsubscribe();
    window.removeEventListener(subviewChange, listener);
  };
}

// replaceState는 뒤로가기와 달리 주소 변경 이벤트를 발생시키지 않는다.
export function replaceWorkspaceUrl(nextUrl: URL) {
  if (nextUrl.href === window.location.href) return;
  const hashChanged = nextUrl.hash !== window.location.hash;
  window.history.replaceState(window.history.state, "", nextUrl);
  window.dispatchEvent(hashChanged ? new HashChangeEvent("hashchange") : new Event(subviewChange));
}

export function readView(hash = window.location.hash): View {
  if (readListLocation(hash)?.saved) return "collection";
  if (isFriendsLocation(hash)) return "friends";
  if (hash === "#print") return "print";
  return workspaceViews.find(view => `#${view.id}` === hash)?.id ?? "discover";
}

export function navigateWorkspace(view: View) {
  const destination = `#${view}`;
  const isReselected = window.location.hash === destination || (!window.location.hash && view === "discover");
  navigateToHash(destination);
  window.scrollTo({ top: 0, behavior: isReselected ? getActionScrollBehavior() : "instant" });
}

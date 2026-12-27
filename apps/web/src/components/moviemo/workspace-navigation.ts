import { CalendarDays, ChartPie, Compass, LibraryBig, Users } from "lucide-react";
import { isFriendsLocation } from "@/lib/group-navigation";
import { readListLocation } from "@/lib/list-navigation";

export const workspaceViews = [
  { id: "discover", label: "발견", short: "발견", icon: Compass },
  { id: "diary", label: "관람일지", short: "일지", icon: CalendarDays },
  { id: "collection", label: "컬렉션", short: "컬렉션", icon: LibraryBig },
  { id: "themes", label: "테마별 취향", short: "취향", icon: ChartPie },
  { id: "friends", label: "친구들", short: "친구", icon: Users },
] as const;

export type View = (typeof workspaceViews)[number]["id"] | "print";

export function subscribeView(listener: () => void) {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}

export function readView(): View {
  const hash = window.location.hash;
  if (readListLocation(hash)?.saved) return "collection";
  if (isFriendsLocation(hash)) return "friends";
  if (hash === "#print") return "print";
  return workspaceViews.find(view => `#${view.id}` === hash)?.id ?? "discover";
}

export function navigateWorkspace(view: View) {
  const isChangingView = readView() !== view;
  const destination = `#${view}`;
  if (window.location.hash !== destination) window.location.hash = destination;
  // Only a tap on the active tab should follow the page's smooth scroll setting.
  window.scrollTo({ top: 0, behavior: isChangingView ? "instant" : "auto" });
}

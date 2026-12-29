import { defineMessage } from "@moviemo/i18n";
import { CalendarDays, ChartPie, Compass, LibraryBig, Users } from "lucide-react";
import { isFriendsLocation } from "@/lib/group-navigation";
import { readListLocation } from "@/lib/list-navigation";

export const workspaceViews = [
  { id: "discover", label: defineMessage("발견"), short: defineMessage("발견"), icon: Compass },
  { id: "diary", label: defineMessage("관람일지"), short: defineMessage("일지"), icon: CalendarDays },
  { id: "collection", label: defineMessage("컬렉션"), short: defineMessage("컬렉션"), icon: LibraryBig },
  { id: "themes", label: defineMessage("테마별 취향"), short: defineMessage("취향"), icon: ChartPie },
  { id: "friends", label: defineMessage("친구들"), short: defineMessage("친구"), icon: Users },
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

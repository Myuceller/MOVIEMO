import type { GroupMovieCategory } from "@/types/group-movie";
import { readCuratedListId } from "./list-navigation";

export type GroupSection = "polls" | GroupMovieCategory | "lists";
export type GroupLocation = { groupId: string | null; section: GroupSection };

const groupSections: GroupSection[] = ["polls", "recommendation", "watched", "lists"];
const groupIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isFriendsLocation(hash: string) {
  return hash === "#friends" || hash === "#friends/groups" || hash.startsWith("#friends/groups/") || parseProfileLocation(hash) !== null;
}

const profileIdPattern = /^[a-zA-Z0-9_-]{1,128}$/;

/** The person whose profile screen the address shows, for example "#friends/user/abc". */
export function parseProfileLocation(hash: string): string | null {
  const parts = hash.replace(/^#/, "").split("/");
  if (parts.length !== 3 || parts[0] !== "friends" || parts[1] !== "user") return null;
  return profileIdPattern.test(parts[2]) ? parts[2] : null;
}

export function formatProfileLocation(profileId: string): string {
  return `#friends/user/${profileId}`;
}

export function parseGroupLocation(hash: string): GroupLocation | null {
  const parts = hash.replace(/^#/, "").split("/");
  if (parts[0] !== "friends" || parts[1] !== "groups") return null;
  if (parts.length === 2) return { groupId: null, section: "polls" };
  if (parts.length > 4 || !groupIdPattern.test(parts[2])) return null;
  // Links saved while films to watch together had their own tab now open the polls.
  const section = parts[3] === "watchlist" ? "polls" : parts[3] ?? "polls";
  if (!groupSections.includes(section as GroupSection)) return null;
  return { groupId: parts[2], section: section as GroupSection };
}

export function formatGroupLocation(location: GroupLocation): string {
  if (!location.groupId) return "#friends/groups";
  return `#friends/groups/${location.groupId}/${location.section}`;
}

export function subscribeToLocation(listener: () => void) {
  window.addEventListener("hashchange", listener);
  window.addEventListener("popstate", listener);
  return () => {
    window.removeEventListener("hashchange", listener);
    window.removeEventListener("popstate", listener);
  };
}

export function readLocationHash() {
  return window.location.hash;
}

export function navigateToHash(hash: string) {
  if (window.location.hash === hash) return;
  const destination = readCuratedListId(window.location.pathname) ? "/app" + hash : hash;
  window.history.pushState(null, "", destination);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

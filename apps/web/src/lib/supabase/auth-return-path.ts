import { isFriendsLocation, parseGroupLocation, parseProfileLocation } from "../group-navigation";
import { isDiaryMonth } from "../diary-navigation";
import { readCuratedListId, readListLocation } from "../list-navigation";

const defaultReturnPath = "/app";
const returnPages = new Set(["/app", "/films", "/settings"]);
const workspaceHashes = new Set(["#discover", "#diary", "#collection", "#themes", "#friends", "#print"]);
const moviePath = /^\/movies\/[1-9]\d*$/;
const profilePath = /^\/people\/[a-zA-Z0-9_-]{1,128}$/;
const sharedListPath = /^\/lists\/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const sharedTierListPath = /^\/tier-lists\/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

export function safeAuthReturnPath(candidate: string | null) {
  if (!candidate || /[\s\\]/u.test(candidate)) return defaultReturnPath;
  if (candidate === "/account/delete" || candidate === "/admin") return candidate;
  const pathname = candidate.split(/[?#]/, 1)[0];
  if (
    returnPages.has(pathname) ||
    readCuratedListId(pathname) ||
    moviePath.test(pathname) ||
    profilePath.test(pathname) ||
    sharedListPath.test(pathname) ||
    sharedTierListPath.test(pathname)
  ) return candidate;
  return defaultReturnPath;
}

export function loginHref(returnPath: string) {
  const next = safeAuthReturnPath(returnPath);
  return next === defaultReturnPath ? "/login" : `/login?${new URLSearchParams({ next })}`;
}

export function workspaceAuthReturnPath(locationHash: string, collectionView: string, diaryMonth?: string) {
  let hash = locationHash;
  if (readListLocation(hash)) return `/app${hash}`;
  if (!workspaceHashes.has(hash)) {
    if (!isFriendsLocation(hash)) return defaultReturnPath;
    if (!parseGroupLocation(hash) && !parseProfileLocation(hash)) hash = "#friends";
  }

  if (hash === "#collection" && (collectionView === "lists" || collectionView === "tier")) {
    const query = new URLSearchParams({ collection: collectionView });
    return `/app?${query}${hash}`;
  }
  if (hash === "#diary" && isDiaryMonth(diaryMonth)) {
    const query = new URLSearchParams({ month: diaryMonth });
    return `/app?${query}${hash}`;
  }
  return `/app${hash}`;
}

export function authCallbackUrl(currentUrl: URL) {
  const destination = currentUrl.pathname === "/login"
    ? currentUrl.searchParams.get("next")
    : currentUrl.pathname + currentUrl.search + currentUrl.hash;
  const next = safeAuthReturnPath(destination);
  const callback = new URL("/auth/callback", currentUrl.origin);
  // Supabase checks the callback allowlist without the fragment and preserves it
  // when PKCE adds the code. Each login keeps its own destination, even in a new tab.
  if (next !== defaultReturnPath) callback.hash = new URLSearchParams({ next }).toString();
  return callback.href;
}

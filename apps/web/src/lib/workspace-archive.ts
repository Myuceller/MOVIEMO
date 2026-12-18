import { isFriendsLocation } from "./group-navigation";

export function getWorkspaceArchiveMode(url: URL): "none" | "overview" | "full" {
  if (url.searchParams.has("movie")) return "full";
  if (isFriendsLocation(url.hash)) return "none";
  if (!url.hash || url.hash === "#discover") return "overview";
  return "full";
}

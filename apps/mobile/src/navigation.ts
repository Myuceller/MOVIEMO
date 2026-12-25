import type { BoardDraft } from "./list-model";

export type AppRoutes = {
  Home: { tab: "discover" | "diary" | "collection" | "themes" | "friends"; insightId?: string } | undefined;
  Settings: undefined;
  Movies: { query: string; page: number };
  Movie: { id: string };
  Community: { profileId: string } | undefined;
  Profile: undefined;
  Print: undefined;
  Lists: { kind: "lists" | "tier-lists"; id?: string; guestTier?: BoardDraft };
};

export function readServerOrigin(configuredUrl: string | undefined, developmentHost?: string) {
  try {
    const address = configuredUrl?.trim() || (developmentHost
      ? "http://" + new URL("http://" + developmentHost).hostname + ":3000"
      : "https://moviemo-app.vercel.app");
    const url = new URL(address);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}

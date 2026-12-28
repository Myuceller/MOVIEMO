import type { BoardDraft } from "./list-model";

export type AppRoutes = {
  Home: {
    tab: "discover" | "diary" | "collection" | "themes" | "friends" | "print";
    collectionFilter?: "all" | "reviews";
  } | undefined;
  Taste: { insightId?: string };
  Settings: undefined;
  Movies: { query: string; page: number };
  Movie: { id: string };
  Community: undefined;
  MemberProfile: { id: string };
  Group: { id: string };
  Profile: undefined;
  Lists: { kind: "lists" | "tier-lists"; id?: string; discoveryId?: string; guestTier?: BoardDraft; draftKey?: string };
};

const productionOrigin = "https://moviemo-app.vercel.app";

export function readServerOrigin(configuredUrl: string | undefined, developmentHost?: string, buildChannel?: string) {
  try {
    // 서명용 빌드는 개발 기본값이나 주소 누락으로 운영 환경에 접속하지 않는다.
    if (buildChannel && !configuredUrl?.trim()) return null;
    const address = configuredUrl?.trim() || (developmentHost
      ? "http://" + new URL("http://" + developmentHost).hostname + ":3000"
      : productionOrigin);
    const url = new URL(address);
    if (buildChannel === "preview" && [productionOrigin, "https://scenelog-nine.vercel.app"].includes(url.origin)) return null;
    const isLocalDevelopment = !buildChannel && developmentHost && url.protocol === "http:";
    if ((url.protocol !== "https:" && !isLocalDevelopment) || url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}

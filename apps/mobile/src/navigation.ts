import type { TasteCardBounds } from "./taste-deck-layout";
import type { BoardDraft } from "./list-model";

export type AppRoutes = {
  Home: {
    tab: "discover" | "diary" | "collection" | "themes" | "friends" | "print";
    tabDirection?: number;
    collectionFilter?: "all" | "reviews";
  } | undefined;
  Taste: { insightId?: string; card?: TasteCardBounds };
  Settings: undefined;
  Movies: { query: string; page: number; moviesOnly?: boolean };
  Movie: { id: string };
  Community: undefined;
  MemberProfile: { id: string };
  Group: { id: string; sharedListId?: string };
  Profile: undefined;
  Lists: { kind: "lists" | "tier-lists"; id?: string; discoveryId?: string; browseLists?: boolean; guestTier?: BoardDraft; draftKey?: string };
};

const productionHost = "moviemo.app";
const productionHosts = new Set([
  productionHost,
  `www.${productionHost}`,
  "moviemo-app.vercel.app",
  "scenelog-nine.vercel.app",
]);

export function readServerOrigin(configuredUrl: string | undefined, developmentHost?: string, buildChannel?: string) {
  try {
    // 서명용 빌드는 개발 기본값이나 주소 누락으로 운영 환경에 접속하지 않는다.
    if (buildChannel && !configuredUrl?.trim()) return null;
    const address = configuredUrl?.trim() || (developmentHost
      ? "http://" + new URL("http://" + developmentHost).hostname + ":3000"
      : `https://${productionHost}`);
    const url = new URL(address);
    if (buildChannel === "preview" && productionHosts.has(url.hostname.replace(/\.$/, ""))) {
      return null;
    }
    const isLocalDevelopment = !buildChannel && developmentHost && url.protocol === "http:";
    if ((url.protocol !== "https:" && !isLocalDevelopment) || url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}

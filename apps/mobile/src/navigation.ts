export type AppRoutes = {
  Home: undefined;
  Movies: { query: string; page: number };
  Movie: { id: string };
  Community: undefined;
  Profile: undefined;
  Print: undefined;
  Lists: { kind: "lists" | "tier-lists"; id?: string };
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

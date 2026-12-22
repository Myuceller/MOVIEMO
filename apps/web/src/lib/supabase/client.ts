import "client-only";
import { AuthClient } from "@supabase/supabase-js";
import { notifyAuthReady } from "./auth-ready";
import { getSupabaseConfig, getSupabaseSessionStorageKey } from "./config";

// The web app reads and writes data through its own API. Only Auth runs in the browser.
let client: { auth: InstanceType<typeof AuthClient> } | undefined;

export function getSupabaseClient() {
  if (client) return client;

  const { url, key } = getSupabaseConfig();
  const projectUrl = url.endsWith("/") ? url : url + "/";
  const pathname = window.location.pathname;
  // These pages exchange their own code so a stored session cannot satisfy a callback.
  const usesExplicitCodeExchange = pathname === "/auth/callback" || pathname === "/auth/reset-password";
  const auth = new AuthClient({
    url: new URL("auth/v1", projectUrl).href,
    headers: { apikey: key, Authorization: `Bearer ${key}` },
    flowType: "pkce",
    persistSession: true,
    storageKey: getSupabaseSessionStorageKey(url),
    autoRefreshToken: true,
    detectSessionInUrl: !usesExplicitCodeExchange,
  });
  client = { auth };
  notifyAuthReady(auth);
  return client;
}

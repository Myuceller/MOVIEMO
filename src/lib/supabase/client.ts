import "client-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseConfig, getSupabaseSessionStorageKey } from "./config";

let client: SupabaseClient | undefined;
export function getSupabaseClient(): SupabaseClient {
  if (!client) {
    const { url, key } = getSupabaseConfig();
    const pathname = window.location.pathname;
    // These pages exchange their own code so a stored session cannot satisfy a callback.
    const usesExplicitCodeExchange = pathname === "/auth/callback" || pathname === "/auth/reset-password";
    client = createClient(url, key, {
      auth: {
        flowType: "pkce",
        persistSession: true,
        storageKey: getSupabaseSessionStorageKey(url),
        autoRefreshToken: true,
        detectSessionInUrl: !usesExplicitCodeExchange,
      },
    });
  }
  return client;
}

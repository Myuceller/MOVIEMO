import "client-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isSceneLogWebView } from "../native-webview";
import { getSupabaseConfig, getSupabaseSessionStorageKey } from "./config";
import { createMobileSessionStorage, sessionStorageError } from "./mobile-session-storage";

let client: SupabaseClient | undefined;
let mobileStorage: ReturnType<typeof createMobileSessionStorage> | undefined;

function getMobileStorage() {
  if (mobileStorage) return mobileStorage;
  const { url } = getSupabaseConfig();
  const sessionKey = getSupabaseSessionStorageKey(url);
  if (!sessionKey) throw sessionStorageError();
  try {
    mobileStorage = createMobileSessionStorage(new URL(url).origin, sessionKey, window.localStorage);
    return mobileStorage;
  } catch {
    throw sessionStorageError();
  }
}

export function getSupabaseSessionStorage() {
  return isSceneLogWebView() ? getMobileStorage() : window.localStorage;
}

export async function requireSessionStorage() {
  if (isSceneLogWebView()) await getMobileStorage().requireAvailable();
}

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
        storage: isSceneLogWebView() ? getMobileStorage() : undefined,
        autoRefreshToken: true,
        detectSessionInUrl: !usesExplicitCodeExchange,
      },
    });
  }
  return client;
}

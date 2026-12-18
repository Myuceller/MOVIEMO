import "client-only";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseClient, getSupabaseSessionStorage, requireSessionStorage } from "./client";
import { getSupabaseConfig, getSupabaseSessionStorageKey } from "./config";
import { createGuestSessionManager } from "./guest-session";

// 연결 대상은 사용자가 기록 합치기를 승인하기 전까지 메모리에만 보관한다.
export function createAccountCandidate() {
  const { url, key } = getSupabaseConfig();
  return createClient(url, key, {
    auth: {
      storageKey: getSupabaseSessionStorageKey(url) + "-candidate",
      flowType: "pkce",
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  }).auth;
}

let manager: ReturnType<typeof createGuestSessionManager> | undefined;

export function getGuestSessionManager() {
  if (manager) return manager;
  const { url } = getSupabaseConfig();
  const storageKey = getSupabaseSessionStorageKey(url);
  if (!storageKey) throw Object.assign(new Error(), { code: "supabase_not_configured" });
  manager = createGuestSessionManager({
    auth: getSupabaseClient().auth,
    storage: getSupabaseSessionStorage(),
    storageKey,
    requireStorage: requireSessionStorage,
    request: fetch,
    async restoreTarget(tokens) {
      const candidate = createAccountCandidate();
      const { data, error } = await candidate.setSession(tokens);
      if (error) throw error;
      if (!data.session) throw Object.assign(new Error(), { code: "merge_failed" });
      return data.session;
    },
  });
  return manager;
}

import type { OwnProfile } from "@/types/social";

export const PROFILE_UPDATED = "moviemo:profile-updated";
export function notifyProfileUpdated(profile: OwnProfile) {
  window.dispatchEvent(new CustomEvent(PROFILE_UPDATED, { detail: profile }));
}
export function fetchOwnProfile(userId: string, signal: AbortSignal): Promise<OwnProfile> {
  return sendProfileRequest(userId, signal, { method: "GET" });
}

export function uploadProfileAvatar(
  userId: string,
  signal: AbortSignal,
  file: File,
): Promise<OwnProfile> {
  return sendProfileRequest(userId, signal, { method: "POST", file });
}

export function deleteProfileAvatar(userId: string, signal: AbortSignal): Promise<OwnProfile> {
  return sendProfileRequest(userId, signal, { method: "DELETE" });
}

async function sendProfileRequest(
  userId: string,
  signal: AbortSignal,
  { method, file }: { method: "GET" | "POST" | "DELETE"; file?: File },
): Promise<OwnProfile> {
  const { getSupabaseClient } = await import("@/lib/supabase/client");
  const { data, error } = await getSupabaseClient().auth.getSession();
  if (error || !data.session || data.session.user.id !== userId) {
    throw new Error("다시 로그인해 주세요.");
  }
  const body = file ? new FormData() : undefined;
  if (file) {
    body!.append("file", file);
  }
  const response = await fetch(method === "GET" ? "/api/profile" : "/api/profile/avatar", {
    method,
    body,
    signal,
    cache: "no-store",
    headers: { Authorization: `Bearer ${data.session.access_token}` },
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    throw new Error(result?.error?.message ?? "프로필을 저장하지 못했습니다. 다시 시도해 주세요.");
  }
  return result;
}

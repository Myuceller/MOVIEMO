import { invalidateAchievements } from "@/lib/achievement-cache-store";
import { authMessage } from "@/lib/supabase/auth-errors";
import type { ArchiveResponse, ArchiveWrite, RecordResponse, RecordWrite, WatchlistWrite, WatchlistResponse } from "@/types/archive";

export class ArchiveRequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export async function requestArchive(userId: string, signal: AbortSignal, body?: ArchiveWrite): Promise<ArchiveResponse> {
  return requestArchiveResource<ArchiveResponse>("/api/archive", userId, signal, body);
}

export async function requestRecord(userId: string, signal: AbortSignal, body: RecordWrite): Promise<RecordResponse> {
  return requestArchiveResource<RecordResponse>("/api/archive/log", userId, signal, body);
}

export async function requestWatchlist(userId: string, signal: AbortSignal, body: WatchlistWrite): Promise<WatchlistResponse> {
  return requestArchiveResource<WatchlistResponse>("/api/archive/watchlist", userId, signal, body);
}

export async function requestArchiveResource<T>(path: string, userId: string, signal: AbortSignal, body?: ArchiveWrite | RecordWrite | WatchlistWrite): Promise<T> {
  const { getSupabaseClient } = await import("@/lib/supabase/client");
  const { data, error } = await getSupabaseClient().auth.getSession();
  if (error) throw new Error(authMessage(error));
  if (!data.session || data.session.user.id !== userId) throw new Error("다시 로그인해 주세요.");
  const token = data.session.access_token;
  const response = await fetch(path, {
    method: body ? "PUT" : "GET", cache: "no-store", signal,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new ArchiveRequestError(response.status, payload?.error?.message ?? "기록 저장소에 연결하지 못했습니다.");
  }
  const result = await response.json();
  if (body) invalidateAchievements(userId);
  return result;
}

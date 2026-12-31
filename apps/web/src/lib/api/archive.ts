import { invalidateAchievements } from "@/lib/achievement-cache-store";
import { authMessage } from "@/lib/supabase/auth-errors";
import { matchesRecordDeletion } from "@moviemo/domain/personal-archive";
import type {
  ArchiveResponse, ArchiveWrite, RecordDelete, RecordDeleteResponse,
  RecordResponse, RecordWrite, WatchlistWrite, WatchlistResponse,
} from "@/types/archive";

export class ArchiveRequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export async function requestArchive(userId: string, signal: AbortSignal, body?: ArchiveWrite): Promise<ArchiveResponse> {
  if (!body) return requestArchiveResource<ArchiveResponse>("/api/archive", userId, signal);
  return requestArchiveResource<ArchiveResponse>("/api/archive", userId, signal, { method: "PUT", body });
}

export async function requestRecord(userId: string, signal: AbortSignal, body: RecordWrite): Promise<RecordResponse> {
  return requestArchiveResource<RecordResponse>("/api/archive/log", userId, signal, { method: "PUT", body });
}

export async function requestWatchlist(userId: string, signal: AbortSignal, body: WatchlistWrite): Promise<WatchlistResponse> {
  return requestArchiveResource<WatchlistResponse>("/api/archive/watchlist", userId, signal, { method: "PUT", body });
}

export async function requestRecordDeletion(userId: string, signal: AbortSignal, body: RecordDelete) {
  const result = await requestArchiveResource<RecordDeleteResponse>("/api/archive/log", userId, signal, {
    method: "DELETE", body,
  });
  if (!matchesRecordDeletion(body, result)) {
    throw new Error("삭제 결과를 확인할 수 없어요. 최신 기록을 불러와 확인해 주세요.");
  }
  return result;
}

export async function requestArchiveResource<T>(
  path: string,
  userId: string,
  signal: AbortSignal,
  change?: { method: "PUT"; body: ArchiveWrite | RecordWrite | WatchlistWrite }
    | { method: "DELETE"; body: RecordDelete },
): Promise<T> {
  const { getSupabaseClient } = await import("@/lib/supabase/client");
  const { data, error } = await getSupabaseClient().auth.getSession();
  if (error) throw new Error(authMessage(error));
  if (!data.session || data.session.user.id !== userId) throw new Error("다시 로그인해 주세요.");
  const token = data.session.access_token;
  const body = change?.body;
  const response = await fetch(path, {
    method: change?.method ?? "GET", cache: "no-store", signal,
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

import { getSupabaseClient } from "@/lib/supabase/client";
import type { FilmList, FilmListChoice, FilmListPoster, FilmListSummary } from "@/types/film-list";

export class FilmListRequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export async function requestLists<T>(
  userId: string | null,
  path = "",
  options?: { method: "POST" | "PUT" | "DELETE"; body: unknown },
  signal?: AbortSignal,
): Promise<T> {
  const headers: Record<string, string> = {};
  if (userId) {
    const { data, error } = await getSupabaseClient().auth.getSession();
    if (error || data.session?.user.id !== userId) throw new Error("다시 로그인해 주세요.");
    headers.Authorization = `Bearer ${data.session.access_token}`;
  }
  if (options) headers["Content-Type"] = "application/json";
  const response = await fetch(`/api/lists${path}`, {
    method: options?.method ?? "GET", headers, cache: "no-store", signal,
    ...(options ? { body: JSON.stringify(options.body) } : {}),
  });
  const payload = await response.json();
  if (!response.ok) throw new FilmListRequestError(response.status, payload?.error?.message ?? "리스트 요청에 실패했어요.");
  return payload;
}

export function fetchFilmListSummaries(userId: string, signal: AbortSignal) {
  return requestLists<FilmListSummary[]>(userId, "?view=summary", undefined, signal);
}

export function fetchFilmListChoices(userId: string, signal: AbortSignal) {
  return requestLists<FilmListChoice[]>(userId, "?view=choices", undefined, signal);
}

export function fetchFilmListDetail(userId: string, listId: string, signal: AbortSignal) {
  return requestLists<FilmList>(userId, `/${encodeURIComponent(listId)}`, undefined, signal);
}

export function fetchFilmListPosters(userId: string, listId: string, offset: number, revision: number, signal: AbortSignal) {
  const query = new URLSearchParams({ offset: String(offset), revision: String(revision) });
  return requestLists<{ posters: FilmListPoster[] }>(userId, `/${encodeURIComponent(listId)}/posters?${query}`, undefined, signal);
}

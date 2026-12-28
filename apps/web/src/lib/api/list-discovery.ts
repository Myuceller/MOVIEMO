import type { AwardCompetition, DiscoveryList, DiscoveryListDetail, DiscoveryOverview } from "@/types/list-discovery";
import { memberAuthorization } from "./social";

export class DiscoveryRequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

type DiscoveryWrite = { saved: boolean } | { listed: boolean; revision: number };

interface DiscoveryOptions {
  signal?: AbortSignal;
  body?: DiscoveryWrite;
  etag?: string | null;
}

async function sendDiscoveryRequest(
  userId: string | null,
  path: string,
  options: DiscoveryOptions,
) {
  const authorization = userId ? await memberAuthorization(userId) : {};
  const response = await fetch(`/api/list-discovery${path}`, {
    method: options.body ? "PUT" : "GET",
    cache: "no-store",
    signal: options.signal,
    headers: {
      ...authorization,
      ...(options.body && { "Content-Type": "application/json" }),
      ...(options.etag && { "If-None-Match": options.etag }),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  if (!response.ok && !(options.etag && response.status === 304)) {
    const payload = await response.json().catch(() => null);
    const message = payload?.error?.message ?? "리스트 요청을 처리하지 못했어요.";
    throw new DiscoveryRequestError(response.status, message);
  }
  return response;
}

async function requestDiscovery<T>(userId: string | null, path: string, options: DiscoveryOptions): Promise<T> {
  const response = await sendDiscoveryRequest(userId, path, options);
  return response.json();
}

export function fetchListPreview(userId: string | null, signal: AbortSignal) {
  return requestDiscovery<{ lists: DiscoveryList[] }>(userId, "?view=preview", { signal });
}

export interface ListDirectorySnapshot {
  userId: string | null;
  overview: DiscoveryOverview;
  etag: string | null;
  checkedAt: number;
}

export async function fetchDiscoveryOverview(
  userId: string | null,
  signal: AbortSignal,
  previous: ListDirectorySnapshot | null,
): Promise<ListDirectorySnapshot> {
  const snapshot = previous?.userId === userId ? previous : null;
  const response = await sendDiscoveryRequest(userId, "", { signal, etag: snapshot?.etag });
  if (response.status === 304 && snapshot) {
    return { ...snapshot, checkedAt: Date.now() };
  }
  const overview = await response.json();
  return { userId, overview, etag: response.headers.get("ETag"), checkedAt: Date.now() };
}

export function fetchDiscoveryList(userId: string | null, listId: string, signal: AbortSignal) {
  return requestDiscovery<DiscoveryListDetail>(userId, `/${encodeURIComponent(listId)}`, { signal });
}

export async function fetchAwardCompetition(listId: string, edition: string, signal: AbortSignal): Promise<AwardCompetition> {
  const path = `/api/list-discovery/${encodeURIComponent(listId)}/competitions/${encodeURIComponent(edition)}`;
  const response = await fetch(path, { signal });
  if (!response.ok) throw new DiscoveryRequestError(response.status, "명단을 불러오지 못했어요.");
  return response.json();
}

export async function setListSaved(userId: string, listId: string, saved: boolean): Promise<void> {
  await requestDiscovery(userId, `/${encodeURIComponent(listId)}/saved`, { body: { saved } });
}

export async function fetchListExposure(userId: string, listId: string, signal: AbortSignal) {
  const path = `/${encodeURIComponent(listId)}/exposure`;
  const result = await requestDiscovery<{ listed: boolean }>(userId, path, { signal });
  return result.listed;
}

export async function setListExposure(
  userId: string,
  listId: string,
  listed: boolean,
  revision: number,
): Promise<void> {
  const path = `/${encodeURIComponent(listId)}/exposure`;
  await requestDiscovery(userId, path, { body: { listed, revision } });
}

import type { AwardCompetition, DiscoveryListDetail, DiscoveryOverview } from "@/types/list-discovery";
import { memberAuthorization } from "./social";

export class DiscoveryRequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

type DiscoveryWrite = { saved: boolean } | { listed: boolean; revision: number };

async function requestDiscovery<T>(
  userId: string | null,
  path: string,
  options: { signal?: AbortSignal; body?: DiscoveryWrite },
): Promise<T> {
  const authorization = userId ? await memberAuthorization(userId) : {};
  const response = await fetch(`/api/list-discovery${path}`, {
    method: options.body ? "PUT" : "GET",
    cache: "no-store",
    signal: options.signal,
    headers: { ...authorization, ...(options.body && { "Content-Type": "application/json" }) },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const message = payload?.error?.message ?? "리스트 요청을 처리하지 못했어요.";
    throw new DiscoveryRequestError(response.status, message);
  }
  return response.json();
}

export function fetchDiscoveryOverview(userId: string | null, signal: AbortSignal) {
  return requestDiscovery<DiscoveryOverview>(userId, "", { signal });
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

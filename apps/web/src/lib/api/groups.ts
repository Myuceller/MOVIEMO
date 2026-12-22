import { getSupabaseClient } from "@/lib/supabase/client";
import type { FilmList } from "@/types/film-list";
import type { GroupAction, GroupDetail, GroupOverview } from "@/types/group";

export class GroupRequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

type GroupRequestOptions = {
  userId: string;
  groupId?: string;
  action?: GroupAction;
  signal?: AbortSignal;
  listId?: string;
};

export function fetchGroupOverview(options: { userId: string; signal?: AbortSignal }) {
  return requestGroups<GroupOverview>(options);
}

export function fetchGroupDetail(options: {
  userId: string;
  groupId: string;
  signal?: AbortSignal;
}) {
  return requestGroups<GroupDetail>(options);
}

export function fetchSharedGroupList(options: {
  userId: string;
  groupId: string;
  listId: string;
  signal?: AbortSignal;
}) {
  return requestGroups<FilmList>(options);
}

export function applyGroupAction(options: {
  userId: string;
  action: GroupAction;
  signal?: AbortSignal;
}) {
  return requestGroups<{ id: string } | { ok: true }>(options);
}

async function requestGroups<T>({
  userId,
  groupId,
  action,
  signal,
  listId,
}: GroupRequestOptions): Promise<T> {
  const { data, error } = await getSupabaseClient().auth.getSession();
  if (error) {
    throw new Error("로그인 상태를 확인하지 못했어요.");
  }
  if (data.session?.user.id !== userId) {
    throw new GroupRequestError(401, "다시 로그인해 주세요.");
  }

  let requestPath = "/api/groups";
  if (groupId) {
    requestPath += `?id=${encodeURIComponent(groupId)}`;
    if (listId) {
      requestPath += `&list=${encodeURIComponent(listId)}`;
    }
  }

  const response = await fetch(requestPath, {
    method: action ? "POST" : "GET",
    cache: "no-store",
    signal,
    headers: {
      Authorization: `Bearer ${data.session.access_token}`,
      ...(action ? { "Content-Type": "application/json" } : {}),
    },
    ...(action ? { body: JSON.stringify(action) } : {}),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new GroupRequestError(response.status, payload?.error?.message ?? "그룹을 불러오지 못했어요.");
  }
  return response.json();
}

export async function fetchGroupPhoto({ userId, groupId, signal }: {
  userId: string;
  groupId: string;
  signal?: AbortSignal;
}): Promise<Blob> {
  const { data, error } = await getSupabaseClient().auth.getSession();
  if (error || data.session?.user.id !== userId) throw new Error("다시 로그인해 주세요.");
  const response = await fetch(`/api/groups?id=${encodeURIComponent(groupId)}&photo=1`, {
    headers: { Authorization: `Bearer ${data.session.access_token}` },
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw new Error("그룹 사진을 불러오지 못했어요.");
  return response.blob();
}

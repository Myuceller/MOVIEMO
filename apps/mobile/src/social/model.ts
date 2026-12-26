import { deadlineAfterDays, deadlineOnDate } from "@moviemo/domain";
import type { FriendshipAction, FriendshipState, OwnProfile, SocialTab } from "@moviemo/types";

export interface SocialScreenProps {
  origin: string;
  onMovie: (id: string) => void;
  onOpenList: (id: string) => void;
  onOpenTier: (id: string) => void;
}

type ProfileSettings = Pick<OwnProfile, "displayName" | "collectionVisibility">;

// 다른 기기에서 바꾼 공개 범위나 닉네임을 이전 값으로 덮어쓰지 않는다.
export function getProfileChanges(saved: ProfileSettings, draft: ProfileSettings) {
  const displayName = draft.displayName.trim();
  if (!displayName) return null;

  const changes: Partial<ProfileSettings> = {};
  if (displayName !== saved.displayName) {
    changes.displayName = displayName;
  }
  if (draft.collectionVisibility !== saved.collectionVisibility) {
    changes.collectionVisibility = draft.collectionVisibility;
  }
  return Object.keys(changes).length ? changes : null;
}

export function toggleSelection(ids: string[], id: string, multiple = true) {
  if (ids.includes(id)) return ids.filter(selectedId => selectedId !== id);
  return multiple ? [...ids, id] : [id];
}

export type Deadline = "threeDays" | "week" | "date" | "none";

// Date가 2월 31일처럼 잘못된 날짜를 자동으로 다음 달로 넘기므로 입력값과 다시 비교한다.
export function pollDeadline(choice: Deadline, date: string, now: Date) {
  if (choice === "none") return null;
  if (choice === "threeDays") return deadlineAfterDays(3, now).toISOString();
  if (choice === "week") return deadlineAfterDays(7, now).toISOString();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
  const deadline = deadlineOnDate(date);
  if (!deadline || deadline <= now) return undefined;
  const [year, month, day] = date.split("-").map(Number);
  if (deadline.getFullYear() !== year || deadline.getMonth() + 1 !== month || deadline.getDate() !== day) {
    return undefined;
  }
  return deadline.toISOString();
}

export const friendshipActions: Record<FriendshipState, FriendshipAction[]> = {
  none: ["request"],
  incoming: ["accept", "decline"],
  outgoing: ["cancel"],
  friends: ["remove"],
};

export function socialQuery(tab: SocialTab, query: string, page: number) {
  const params = new URLSearchParams({ tab, page: String(page) });
  if (query.trim()) params.set("q", query.trim());
  return "/api/social?" + params;
}

export function publicQuery(query: string, profileId?: string, cursor?: string) {
  const params = new URLSearchParams();
  if (profileId) params.set("profile", profileId);
  if (query.trim()) params.set("q", query.trim());
  if (cursor) params.set("cursor", cursor);
  return "/api/public/social?" + params;
}

export function sharedListQuery(groupId: string, listId: string) {
  return "/api/groups?" + new URLSearchParams({ id: groupId, list: listId });
}

// 공유 링크는 이동할 앱 화면과 ID만 읽는다. 입력한 주소에 인증 정보를 보내지 않는다.
export function readSharedCollection(input: string, origin: string) {
  try {
    const url = new URL(input.trim());
    if (url.username || url.password || url.origin !== origin) return null;
    const match = /^\/(lists|tier-lists)\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/?$/i.exec(url.pathname);
    if (!match) return null;
    return { kind: match[1].toLowerCase(), id: match[2] };
  } catch {
    return null;
  }
}

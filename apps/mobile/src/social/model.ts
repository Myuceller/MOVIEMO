import { countVotes, deadlineAfterDays, deadlineOnDate } from "@moviemo/domain";
import { getTranslator } from "@moviemo/i18n";
import type {
  ArchiveMovie, FriendshipAction, FriendshipState, GroupMember, GroupPollCandidate, GroupShare, OwnProfile, SocialTab,
} from "@moviemo/types";

export interface SocialScreenProps {
  origin: string;
  onMovie: (id: string) => void;
  onOpenList: (id: string) => void;
  onOpenTier: (id: string) => void;
}

type SharingSettings = Pick<OwnProfile, "collectionVisibility" | "shareRatings" | "shareReviews">;
type ProfileSettings = SharingSettings & Pick<OwnProfile, "displayName">;
export type VisibilityDraft = Required<SharingSettings>;

export function supportsFieldSharing(profile: SharingSettings) {
  return typeof profile.shareRatings === "boolean" && typeof profile.shareReviews === "boolean";
}

export function getVisibilityDraft(profile: SharingSettings): VisibilityDraft {
  return {
    collectionVisibility: profile.collectionVisibility,
    shareRatings: profile.shareRatings ?? true,
    shareReviews: profile.shareReviews ?? true,
  };
}

export function describeSharedFields(draft: VisibilityDraft, t = getTranslator("ko")) {
  if (draft.shareRatings && draft.shareReviews) return t("별점과 리뷰 공개");
  if (draft.shareRatings) return t("별점만 공개");
  if (draft.shareReviews) return t("리뷰만 공개");
  return t("관람 사실만 공개");
}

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
  // 구버전 서버에서는 공개 대상만 변경해 두 항목이 함께 노출되는 일을 막는다.
  if (!supportsFieldSharing(saved)) {
    if (changes.collectionVisibility && changes.collectionVisibility !== "private") return null;
  } else if (draft.collectionVisibility !== "private") {
    // 공개 대상이 달라질 때는 숨긴 항목도 함께 보내 다른 곳에서 변경된 값으로 공개되지 않게 한다.
    for (const field of ["shareRatings", "shareReviews"] as const) {
      const enabled = draft[field];
      if (enabled === undefined) continue;
      if (enabled !== saved[field] || (changes.collectionVisibility && !enabled)) {
        changes[field] = enabled;
      }
    }
  }
  return Object.keys(changes).length ? changes : null;
}

export function toggleSelection(ids: string[], id: string, multiple = true) {
  if (ids.includes(id)) return ids.filter(selectedId => selectedId !== id);
  return multiple ? [...ids, id] : [id];
}

export function availablePollSuggestions(
  shares: Pick<GroupShare, "movie" | "movieCategory">[],
  candidates: Pick<GroupPollCandidate, "movie">[],
) {
  const excluded = new Set(candidates.map(candidate => candidate.movie.id));
  const suggestions: ArchiveMovie[] = [];
  for (const { movie, movieCategory } of shares) {
    if (movieCategory !== "recommendation" || !movie || excluded.has(movie.id)) continue;
    suggestions.push(movie);
    excluded.add(movie.id);
  }
  return suggestions;
}

export function orderedCandidates<Candidate extends Pick<GroupPollCandidate, "id" | "voteCount">>(
  candidates: Candidate[], isClosed: boolean,
) {
  if (!isClosed) return candidates;
  return [...candidates].sort((left, right) => countVotes(right) - countVotes(left));
}

export function describePollVotes(
  candidate: Pick<GroupPollCandidate, "voteCount" | "voterIds">,
  isAnonymous: boolean,
  memberNames: ReadonlyMap<string, string>,
  t = getTranslator("ko"),
) {
  if (typeof candidate.voteCount !== "number") return undefined;
  const count = t("{count}표", { count: candidate.voteCount });
  if (isAnonymous || !candidate.voterIds) return count;
  const names = candidate.voterIds.map(id => memberNames.get(id)).filter(Boolean);
  return [count, ...names].join(" · ");
}

export function watcherPermissions(
  share: Pick<GroupShare, "authorId" | "watchers">,
  userId: string | null,
) {
  const canEdit = share.authorId === userId;
  return {
    canEdit,
    canRemoveSelf: !canEdit && share.watchers.some(watcher => watcher.id === userId),
  };
}

// 표시 순서가 바뀌어도 같은 명단이면 작성 중인 선택을 그대로 유지한다.
export function hasWatcherListChanged(expectedIds: string[], watchers: GroupMember[]) {
  const currentIds = new Set(watchers.map(watcher => watcher.id));
  return expectedIds.length !== currentIds.size || expectedIds.some(id => !currentIds.has(id));
}

export type Deadline = "threeDays" | "week" | "date" | "none";

// 투표는 관람일과 달리 웹과 동일하게 기기 현지 시각 18시에 마감한다.
export function pollDate(daysFromToday: number, now: Date) {
  const date = deadlineAfterDays(daysFromToday, now);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return [date.getFullYear(), month, day].join("-");
}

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

export function socialQuery(tab: Exclude<SocialTab, "feed">, query: string, page: number) {
  const params = new URLSearchParams({ tab, page: String(page) });
  if (query.trim()) params.set("q", query.trim());
  return "/api/social?" + params;
}

export function socialViewer(session: {
  user: { id: string; is_anonymous?: boolean };
  access_token: string;
} | null) {
  // 서버 게스트도 본인 ID로 친구·그룹을 이용하고 차단 관계를 적용한다.
  if (!session) return { userId: null, token: undefined, isMember: false };
  return {
    userId: session.user.id,
    token: session.access_token,
    isMember: !session.user.is_anonymous,
  };
}

// 회원 전용 작업에 사용한다. 차단 관계를 확인하는 공개 조회에는 게스트 토큰도 필요하다.
export function getMemberToken(viewer: { isMember: boolean; token?: string }) {
  return viewer.isMember ? viewer.token : undefined;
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

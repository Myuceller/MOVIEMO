import type { ArchiveMovie } from "./archive-movie";

export type CollectionVisibility = "private" | "friends" | "public";
export interface OwnProfile {
  savedAvatars?: { sourceId: string; url: string | null }[];
  id: string;
  displayName: string;
  collectionVisibility: CollectionVisibility;
  /** 항목별 공개 설정을 지원하는 서버가 본인 프로필에 반환한다. */
  shareRatings?: boolean;
  shareReviews?: boolean;
  avatarUrl: string | null;
  equippedTitle: string;
}
export type FriendshipState = "none" | "outgoing" | "incoming" | "friends";
export type FriendshipAction = "request" | "accept" | "decline" | "cancel" | "remove";
export interface SocialProfile extends OwnProfile {
  canViewCollection: boolean;
  friendship: FriendshipState;
  commonGroupNames?: string[];
  friendCount: number;
  ratedCount: number | null;
  reviewCount: number | null;
}
export interface SocialRecord {
  id: string;
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  equippedTitle: string;
  movie: ArchiveMovie;
  rating: number | null;
  review: string;
  spoiler: boolean;
  createdAt: string;
}
export type SocialTab = "feed" | "discover" | "friends" | "incoming" | "outgoing";
export interface SocialList { users: SocialProfile[]; records: SocialRecord[]; page: number; hasNext: boolean }
export interface SocialTasteSummary {
  favouriteGenres: string[];
  averageRating: number | null;
  topRated: { title: string; rating: number } | null;
  /** 두 사람이 모두 기록한 영화 수. 본인 프로필에서는 null이다. */
  sharedCount: number | null;
}
export interface SocialCollection {
  profile: SocialProfile;
  records: SocialRecord[];
  /** 컬렉션을 볼 권한이 없으면 취향도 공개하지 않는다. */
  taste: SocialTasteSummary | null;
  page: number;
  hasNext: boolean;
}
export interface SocialSummary {
  incomingRequests: number;
  incomingGroupInvitations: number;
}

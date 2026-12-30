import type { SocialProfile, SocialRecord } from "./social";
export interface PublicProfile extends Pick<SocialProfile, "id" | "displayName" | "shareRatings" | "shareReviews"> {
  /** 구버전 앱에는 공개된 항목의 개수만 보낸다. 숨긴 항목은 0과 해당 공개 설정 false를 함께 보낸다. */
  ratedCount: number;
  reviewCount: number;
}
export interface PublicSocial {
  profiles: PublicProfile[];
  records: SocialRecord[];
  page: number;
  hasNext: boolean;
  nextCursor: string | null;
}

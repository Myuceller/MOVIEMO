import type { SocialRecord } from "./social";
export interface PublicProfile { id: string; displayName: string; ratedCount: number; reviewCount: number }
export interface PublicSocial {
  profiles: PublicProfile[];
  records: SocialRecord[];
  page: number;
  hasNext: boolean;
  nextCursor: string | null;
}

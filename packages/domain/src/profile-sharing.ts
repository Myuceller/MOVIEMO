import type { OwnProfile } from "@moviemo/types";

type SharingSettings = Pick<OwnProfile, "collectionVisibility" | "shareRatings" | "shareReviews">;
type ProfileChanges = Partial<SharingSettings & Pick<OwnProfile, "displayName">>;

// 다른 기기에서 공개 설정을 바꿨는지 서버가 확인할 수 있도록 편집 전의 세 항목만 보낸다.
export function withExpectedSharing<Changes extends ProfileChanges>(
  profile: SharingSettings,
  changes: Changes,
): Changes & { expectedSharing?: Required<SharingSettings> } {
  const changesSharing = changes.collectionVisibility !== undefined
    || changes.shareRatings !== undefined
    || changes.shareReviews !== undefined;
  const { collectionVisibility, shareRatings, shareReviews } = profile;
  if (!changesSharing || !collectionVisibility
    || typeof shareRatings !== "boolean" || typeof shareReviews !== "boolean") {
    return changes;
  }
  return { ...changes, expectedSharing: { collectionVisibility, shareRatings, shareReviews } };
}

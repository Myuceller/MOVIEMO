import type { OwnProfile } from "@moviemo/types";

export type ProfileSettings = Pick<OwnProfile, "displayName" | "collectionVisibility" | "shareRatings" | "shareReviews">;

// 다른 탭에서 바뀐 값을 덮어쓰지 않도록 이 화면에서 수정한 항목만 보낸다.
export function buildProfileChanges(saved: ProfileSettings, draft: ProfileSettings) {
  const displayName = draft.displayName.trim();
  const changes: Partial<ProfileSettings> = {};
  if (displayName !== saved.displayName.trim()) {
    changes.displayName = displayName;
  }
  if (draft.collectionVisibility !== saved.collectionVisibility) {
    changes.collectionVisibility = draft.collectionVisibility;
  }
  if (draft.shareRatings !== undefined && draft.shareRatings !== saved.shareRatings) {
    changes.shareRatings = draft.shareRatings;
  }
  if (draft.shareReviews !== undefined && draft.shareReviews !== saved.shareReviews) {
    changes.shareReviews = draft.shareReviews;
  }
  return Object.keys(changes).length ? changes : null;
}

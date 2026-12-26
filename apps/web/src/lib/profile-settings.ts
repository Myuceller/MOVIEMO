import type { OwnProfile } from "@moviemo/types";

type ProfileSettings = Pick<OwnProfile, "displayName" | "collectionVisibility">;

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
  return Object.keys(changes).length ? changes : null;
}

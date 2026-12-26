"use client";

import { lazy, Suspense } from "react";
import { Modal } from "@/components/moviemo/ui";
import type { UserProfileProps } from "./user-profile-content";
import { UserProfileSkeleton } from "./user-profile-skeleton";

const UserProfileContent = lazy(async () => {
  const { UserProfileContent } = await import("./user-profile-content");
  return { default: UserProfileContent };
});

export function UserProfileDialog(props: UserProfileProps) {
  const fallback = (
    <UserProfileSkeleton
      isOwnProfile={props.userId === props.profileId}
      canViewCollection={props.canViewCollection}
    />
  );

  return (
    <Modal title="프로필" onClose={props.onClose}>
      <Suspense fallback={fallback}>
        <UserProfileContent {...props} />
      </Suspense>
    </Modal>
  );
}

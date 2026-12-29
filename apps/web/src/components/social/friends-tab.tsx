"use client";

import { useI18n } from "@moviemo/i18n/client";
import { lazy, Suspense, useSyncExternalStore } from "react";
import { ArrowRight, Mail } from "lucide-react";
import {
  formatGroupLocation, formatProfileLocation, navigateToHash, parseGroupLocation, parseProfileLocation, readLocationHash, subscribeToLocation,
} from "@/lib/group-navigation";
import type { ArchiveMovie } from "@/lib/archive-movies";
import { FriendsHeader, type FriendsMenu } from "./friends-header";
import { FriendsDirectorySkeleton, GroupsPanelSkeleton } from "./friends-tab-skeleton";
import { ProfilePageSkeleton } from "./user-profile-skeleton";
import styles from "./friends-tab.module.css";

export { FriendsTabSkeleton } from "./friends-tab-skeleton";

// 제목과 메뉴는 즉시 표시하고, 선택한 메뉴의 본문만 내려받는다.
const FriendsDirectory = lazy(async () => {
  const { FriendsDirectory } = await import("./friends-directory");
  return { default: FriendsDirectory };
});
const GroupsPanel = lazy(async () => {
  const { GroupsPanel } = await import("./groups-panel");
  return { default: GroupsPanel };
});
const FriendProfilePage = lazy(async () => {
  const { FriendProfilePage } = await import("./friend-profile-page");
  return { default: FriendProfilePage };
});

const groupListHash = formatGroupLocation({ groupId: null, section: "polls" });

export function FriendsTab({
  userId,
  onOpenMovie,
  incomingRequests,
  incomingGroupInvitations,
  isSummaryPending,
}: {
  userId: string;
  incomingRequests: number;
  incomingGroupInvitations: number;
  isSummaryPending: boolean;
  onOpenMovie: (movie: ArchiveMovie) => void;
}) {
  const { t } = useI18n();
  const locationHash = useSyncExternalStore(subscribeToLocation, readLocationHash, () => "");
  const groupLocation = parseGroupLocation(locationHash);
  const profileId = parseProfileLocation(locationHash);
  const selectedMenu: FriendsMenu = groupLocation ? "groups" : "friends";
  const isInsideGroup = Boolean(groupLocation?.groupId);

  function selectMenu(menu: FriendsMenu) {
    navigateToHash(menu === "groups" ? groupListHash : "#friends");
  }

  function openProfile(selectedProfileId: string) {
    navigateToHash(formatProfileLocation(selectedProfileId));
  }

  function leaveProfile() {
    navigateToHash("#friends");
  }

  if (profileId) {
    return (
      <section className={`${styles.page} ${styles.profilePage}`} aria-label={t("친구들의 장면")}>
        <Suspense fallback={<ProfilePageSkeleton onBack={leaveProfile} />}>
          <FriendProfilePage
            key={profileId}
            userId={userId}
            profileId={profileId}
            onBack={leaveProfile}
            onMovie={onOpenMovie}
          />
        </Suspense>
      </section>
    );
  }

  const invitationNotice = (
    <div aria-live="polite" aria-atomic="true">
      {incomingGroupInvitations > 0 && (
        <a className={styles.invitationNotice} href={groupListHash}>
          <span><Mail size={18} aria-hidden="true" />{t("받은 그룹 초대 {count}개", { count: incomingGroupInvitations })}</span>
          <span>{t("초대 확인")}{" "}<ArrowRight size={15} aria-hidden="true" /></span>
        </a>
      )}
    </div>
  );

  return <section className={styles.page} aria-label={isInsideGroup ? t("내 그룹") : t("친구들의 장면")}>
    {!isInsideGroup && (
      <FriendsHeader selectedMenu={selectedMenu} incomingRequests={incomingRequests} onSelect={selectMenu} />
    )}
    {isInsideGroup && invitationNotice}
    {groupLocation ? (
      <Suspense fallback={
        <GroupsPanelSkeleton groupLocation={groupLocation} incomingInvitations={incomingGroupInvitations} />
      }>
        <GroupsPanel
          key={groupLocation.groupId ?? "group-list"}
          userId={userId}
          onMovie={onOpenMovie}
          groupLocation={groupLocation}
          incomingInvitations={incomingGroupInvitations}
        />
      </Suspense>
    ) : (
      <Suspense fallback={
        <FriendsDirectorySkeleton incomingRequests={incomingRequests} isSummaryPending={isSummaryPending}>
          {invitationNotice}
        </FriendsDirectorySkeleton>
      }>
        <FriendsDirectory
          userId={userId}
          incomingRequests={incomingRequests}
          isSummaryPending={isSummaryPending}
          invitationNotice={invitationNotice}
          onOpenProfile={openProfile}
        />
      </Suspense>
    )}
  </section>;
}

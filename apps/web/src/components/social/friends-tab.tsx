"use client";

import Link from "next/link";
import { lazy, Suspense, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { ArrowRight, Mail, Search, Settings } from "lucide-react";
import { ContentSkeleton } from "@/components/ui/content-skeleton";
import {
  formatGroupLocation, formatProfileLocation, navigateToHash, parseGroupLocation, parseProfileLocation, readLocationHash, subscribeToLocation,
} from "@/lib/group-navigation";
import type { ArchiveMovie } from "@/lib/archive-movies";
import { RequestBadge } from "./request-badge";
import { VisibilityLine } from "./visibility-line";
import styles from "./friends-tab.module.css";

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

type FriendsMenu = "groups" | "friends";

const menuItems: { id: FriendsMenu; label: string }[] = [
  { id: "groups", label: "그룹" },
  { id: "friends", label: "친구" },
];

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
  const locationHash = useSyncExternalStore(subscribeToLocation, readLocationHash, () => "");
  const groupLocation = parseGroupLocation(locationHash);
  const profileId = parseProfileLocation(locationHash);
  const selectedMenu: FriendsMenu = groupLocation ? "groups" : "friends";
  const selectedIndex = menuItems.findIndex(item => item.id === selectedMenu);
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
      <section className={`${styles.page} ${styles.profilePage}`} aria-label="친구들의 장면">
        <Suspense fallback={<ContentSkeleton variant="profile" label="프로필을 불러오는 중" />}>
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
          <span><Mail size={18} aria-hidden="true" />받은 그룹 초대 {incomingGroupInvitations}개</span>
          <span>초대 확인 <ArrowRight size={15} aria-hidden="true" /></span>
        </a>
      )}
    </div>
  );

  return <section className={styles.page} aria-label={isInsideGroup ? "내 그룹" : "친구들의 장면"}>
    {!isInsideGroup && <>
      <div className={styles.titleRow}>
        <h1>친구들의 장면</h1>
        <Link href="/settings" className={styles.gear} aria-label="프로필 설정"><Settings size={20} aria-hidden="true" /></Link>
      </div>
      <div className={styles.menu} role="group" aria-label="친구와 그룹 메뉴">
        {menuItems.map(item => {
          const showsRequestCount = item.id === "friends" && incomingRequests > 0;
          return <button
            type="button"
            key={item.id}
            aria-label={showsRequestCount ? `친구, 받은 요청 ${incomingRequests}개` : undefined}
            aria-pressed={selectedMenu === item.id}
            onClick={() => selectMenu(item.id)}
          >
            <span className={styles.menuLabel}>
              {item.label}
              {showsRequestCount && <RequestBadge count={incomingRequests} />}
            </span>
          </button>;
        })}
        <i className={styles.menuLine} style={{ "--menu-index": selectedIndex } as CSSProperties} aria-hidden="true" />
      </div>
    </>}
    {isInsideGroup && invitationNotice}
    {!groupLocation && <VisibilityLine userId={userId} />}
    {groupLocation ? (
      <Suspense fallback={
        <div className={styles.pendingGroup}>
          <ContentSkeleton variant={isInsideGroup ? "group-detail" : "groups"} label="그룹을 불러오는 중" />
        </div>
      }>
        <GroupsPanel
          key={groupLocation.groupId ?? "group-list"}
          userId={userId}
          onMovie={onOpenMovie}
          groupLocation={groupLocation}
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

function FriendsDirectorySkeleton({ incomingRequests, isSummaryPending, children }: {
  incomingRequests: number;
  isSummaryPending: boolean;
  children: ReactNode;
}) {
  const hasRequests = incomingRequests > 0;
  return <>
    <div className={styles.toolbar} aria-hidden="true">
      <div className={styles.search}>
        <Search size={18} />
        <span className={styles.pendingSearch} />
      </div>
    </div>
    {children}
    {isSummaryPending ? (
      <ContentSkeleton variant="people" count={2} label="친구 요청과 초대를 확인하는 중" />
    ) : (
      <section aria-busy="true">
        <h2 className={styles.sectionLabel}>
          {hasRequests ? <>받은 요청 <span>{incomingRequests}</span></> : "친구"}
        </h2>
        <ContentSkeleton variant="people" count={hasRequests ? 1 : 4} label="친구 정보를 불러오는 중" />
      </section>
    )}
  </>;
}

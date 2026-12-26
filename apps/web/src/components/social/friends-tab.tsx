"use client";

import Link from "next/link";
import { useSyncExternalStore, type CSSProperties } from "react";
import { ArrowRight, Mail, Settings } from "lucide-react";
import {
  formatGroupLocation, formatProfileLocation, navigateToHash, parseGroupLocation, parseProfileLocation, readLocationHash, subscribeToLocation,
} from "@/lib/group-navigation";
import type { ArchiveMovie } from "@/lib/archive-movies";
import { FriendProfilePage } from "./friend-profile-page";
import { FriendsDirectory } from "./friends-directory";
import { GroupsPanel } from "./groups-panel";
import { RequestBadge } from "./request-badge";
import styles from "./friends-tab.module.css";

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
  // Inside a group or a friend's profile, that screen's own header takes over.
  const isInsideGroup = Boolean(groupLocation?.groupId);
  const hasOwnHeader = isInsideGroup || profileId !== null;

  function selectMenu(menu: FriendsMenu) {
    navigateToHash(menu === "groups" ? groupListHash : "#friends");
  }

  function openProfile(selectedProfileId: string) {
    navigateToHash(formatProfileLocation(selectedProfileId));
  }

  function leaveProfile() {
    navigateToHash("#friends");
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

  return <section className={profileId ? `${styles.page} ${styles.profilePage}` : styles.page} aria-label={isInsideGroup ? "내 그룹" : "친구들의 장면"}>
    {!hasOwnHeader && <>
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
    {profileId ? (
      <FriendProfilePage key={profileId} userId={userId} profileId={profileId} onBack={leaveProfile} onMovie={onOpenMovie} />
    ) : groupLocation ? (
      <GroupsPanel
        key={groupLocation.groupId ?? "group-list"}
        userId={userId}
        onMovie={onOpenMovie}
        groupLocation={groupLocation}
      />
    ) : (
      <FriendsDirectory
        userId={userId}
        incomingRequests={incomingRequests}
        isSummaryPending={isSummaryPending}
        invitationNotice={invitationNotice}
        onOpenProfile={openProfile}
      />
    )}
  </section>;
}

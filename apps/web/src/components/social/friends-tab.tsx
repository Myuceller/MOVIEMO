"use client";

import Link from "next/link";
import { useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import { ArrowRight, Mail, Settings } from "lucide-react";
import { formatGroupLocation, navigateToHash, parseGroupLocation, readLocationHash, subscribeToLocation } from "@/lib/group-navigation";
import type { ArchiveMovie } from "@/lib/archive-movies";
import { FriendsDirectory } from "./friends-directory";
import { FriendsNews } from "./friends-news";
import { GroupsPanel } from "./groups-panel";
import { RequestBadge } from "./request-badge";
import { UserProfileDialog } from "./user-profile-dialog";
import styles from "./friends-tab.module.css";

type FriendsMenu = "news" | "groups" | "friends";

const menuItems: { id: FriendsMenu; label: string }[] = [
  { id: "news", label: "소식" },
  { id: "groups", label: "그룹" },
  { id: "friends", label: "친구" },
];

const groupListHash = formatGroupLocation({ groupId: null, section: "polls" });

export function FriendsTab({ userId, onOpenMovie, incomingRequests, incomingGroupInvitations }: {
  userId: string;
  incomingRequests: number;
  incomingGroupInvitations: number;
  onOpenMovie: (movie: ArchiveMovie) => void;
}) {
  const locationHash = useSyncExternalStore(subscribeToLocation, readLocationHash, () => "");
  const groupLocation = parseGroupLocation(locationHash);
  // Groups live in the address so they can be linked to; the other two pages are only state.
  const [pageOutsideGroups, setPageOutsideGroups] = useState<"news" | "friends">("news");
  const selectedMenu: FriendsMenu = groupLocation ? "groups" : pageOutsideGroups;
  const selectedIndex = menuItems.findIndex(item => item.id === selectedMenu);
  const [profileId, setProfileId] = useState<string | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  // Inside a group the group's own header and tabs take over.
  const isInsideGroup = Boolean(groupLocation?.groupId);

  function selectMenu(menu: FriendsMenu) {
    if (menu === "groups") {
      navigateToHash(groupListHash);
      return;
    }
    if (groupLocation) navigateToHash("#friends");
    setPageOutsideGroups(menu);
  }

  function findFriends() {
    // The search box has to be on screen before it can take focus.
    flushSync(() => selectMenu("friends"));
    searchInput.current?.focus();
  }

  function renderPage() {
    if (groupLocation) {
      return <GroupsPanel key={groupLocation.groupId ?? "group-list"} userId={userId} onMovie={onOpenMovie} groupLocation={groupLocation} />;
    }
    if (pageOutsideGroups === "friends") {
      return <FriendsDirectory userId={userId} incomingRequests={incomingRequests} searchInputRef={searchInput} onOpenProfile={setProfileId} />;
    }
    return <FriendsNews userId={userId} onOpenMovie={onOpenMovie} onOpenProfile={setProfileId} onFindFriends={findFriends} />;
  }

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
    <div aria-live="polite" aria-atomic="true">
      {incomingGroupInvitations > 0 && (!groupLocation || groupLocation.groupId) && (
        <a className={styles.invitationNotice} href={groupListHash}>
          <span><Mail size={18} aria-hidden="true" />받은 그룹 초대 {incomingGroupInvitations}개</span>
          <span>초대 확인 <ArrowRight size={15} aria-hidden="true" /></span>
        </a>
      )}
    </div>
    {renderPage()}
    {profileId && <UserProfileDialog key={profileId} userId={userId} profileId={profileId} onClose={() => setProfileId(null)} onMovie={onOpenMovie} />}
  </section>;
}

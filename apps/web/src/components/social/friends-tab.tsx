"use client";

import { useState, useSyncExternalStore } from "react";
import { ArrowRight, Mail } from "lucide-react";
import { formatGroupLocation, navigateToHash, parseGroupLocation, readLocationHash, subscribeToLocation } from "@/lib/group-navigation";
import type { ArchiveMovie } from "@/lib/archive-movies";
import type { ProfilePreview } from "./people-list";
import { FriendsDirectory } from "./friends-directory";
import { GroupsPanel } from "./groups-panel";
import { FriendsHeader, type FriendsMenu } from "./friends-header";
import { UserProfileDialog } from "./user-profile-dialog";
import styles from "./friends-tab.module.css";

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
  const selectedMenu: FriendsMenu = groupLocation ? "groups" : "friends";
  const [selectedProfile, setSelectedProfile] = useState<ProfilePreview | null>(null);
  // Inside a group the group's own header and tabs take over.
  const isInsideGroup = Boolean(groupLocation?.groupId);

  function selectMenu(menu: FriendsMenu) {
    navigateToHash(menu === "groups" ? groupListHash : "#friends");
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
    {!isInsideGroup && (
      <FriendsHeader selectedMenu={selectedMenu} incomingRequests={incomingRequests} onSelect={selectMenu} />
    )}
    {isInsideGroup && invitationNotice}
    {groupLocation ? (
      <GroupsPanel
        key={groupLocation.groupId ?? "group-list"}
        userId={userId}
        onMovie={onOpenMovie}
        groupLocation={groupLocation}
        incomingInvitations={incomingGroupInvitations}
      />
    ) : (
      <FriendsDirectory
        userId={userId}
        incomingRequests={incomingRequests}
        isSummaryPending={isSummaryPending}
        invitationNotice={invitationNotice}
        onOpenProfile={setSelectedProfile}
      />
    )}
    {selectedProfile && (
      <UserProfileDialog
        key={selectedProfile.id}
        userId={userId}
        profileId={selectedProfile.id}
        canViewCollection={selectedProfile.canViewCollection}
        onClose={() => setSelectedProfile(null)}
        onMovie={onOpenMovie}
      />
    )}
  </section>;
}

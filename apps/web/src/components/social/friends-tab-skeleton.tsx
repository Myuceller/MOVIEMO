"use client";

import { useI18n } from "@moviemo/i18n/client";
import dynamic from "next/dynamic";
import { RequestButtons } from "./request-buttons";
import { Search } from "lucide-react";
import type { GroupLocation } from "@/lib/group-navigation";
import { FriendsHeader } from "./friends-header";
import { PeopleSkeletons } from "./people-skeletons";
import { ProfilePageSkeleton } from "./user-profile-skeleton";
import visibility from "./visibility-line.module.css";
import styles from "./friends-tab.module.css";

export const GroupsPanelSkeleton = dynamic(() => import("./group-skeletons").then(module => module.GroupsPanelSkeleton));

export function FriendsTabSkeleton({ groupLocation, profileId }: {
  groupLocation?: GroupLocation | null;
  profileId?: string | null;
}) {
  if (profileId) {
    return (
      <section className={`${styles.page} ${styles.profilePage}`}>
        <ProfilePageSkeleton />
      </section>
    );
  }
  return (
    <section className={styles.page}>
      {!groupLocation?.groupId && (
        <div inert aria-hidden="true">
          <FriendsHeader selectedMenu={groupLocation ? "groups" : "friends"} />
        </div>
      )}
      {groupLocation ? (
        <GroupsPanelSkeleton groupLocation={groupLocation} />
      ) : (
        <FriendsDirectorySkeleton />
      )}
    </section>
  );
}

export function VisibilityLineSkeleton() {
  return <div className={visibility.line} aria-hidden="true"><span className={visibility.placeholder} /></div>;
}

export function FriendsDirectorySkeleton({ incomingRequests }: { incomingRequests?: number }) {
  const { t } = useI18n();
  return <>
    <div inert aria-hidden="true" className={styles.toolbar}>
      <div className={styles.search}>
        <Search size={18} />
        <input readOnly placeholder={t("닉네임으로 친구 찾기")} />
        <button type="button">{t("검색")}</button>
      </div>
      <RequestButtons incomingCount={incomingRequests} />
    </div>
    <section aria-busy="true">
      <div className={styles.listHeading}>
        <h2 className={styles.sectionLabel}>{t("친구")}</h2>
        <VisibilityLineSkeleton />
      </div>
      <PeopleSkeletons tab="friends" />
    </section>
  </>;
}

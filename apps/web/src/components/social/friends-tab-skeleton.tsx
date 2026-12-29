"use client";

import { useI18n } from "@moviemo/i18n/client";
import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import { Search } from "lucide-react";
import type { GroupLocation } from "@/lib/group-navigation";
import { FriendsHeader } from "./friends-header";
import { FriendsListSkeleton, PeopleSkeletons } from "./people-skeletons";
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
        <FriendsDirectorySkeleton isSummaryPending />
      )}
    </section>
  );
}

export function VisibilityLineSkeleton() {
  return <div className={visibility.line} aria-hidden="true"><span className={visibility.placeholder} /></div>;
}

export function FriendsDirectorySkeleton({ incomingRequests = 0, isSummaryPending, children }: {
  incomingRequests?: number;
  isSummaryPending: boolean;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const hasRequests = incomingRequests > 0;
  return <>
    <VisibilityLineSkeleton />
    <div inert aria-hidden="true" className={styles.toolbar}>
      <div className={styles.search}>
        <Search size={18} />
        <input readOnly placeholder={t("닉네임으로 친구 찾기")} />
        <button type="button">{t("검색")}</button>
      </div>
    </div>
    {children}
    {isSummaryPending ? <FriendsListSkeleton /> : (
      <section className={hasRequests ? styles.requestList : undefined} aria-busy="true">
        <h2 className={styles.sectionLabel}>
          {hasRequests ? <>{t("받은 요청")}{" "}<span>{incomingRequests}</span></> : t("친구")}
        </h2>
        <PeopleSkeletons tab={hasRequests ? "incoming" : "friends"} count={hasRequests ? Math.min(incomingRequests, 10) : 4} />
      </section>
    )}
  </>;
}

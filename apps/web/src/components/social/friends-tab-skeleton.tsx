import type { ReactNode } from "react";
import { Search } from "lucide-react";
import type { GroupLocation } from "@/lib/group-navigation";
import { FriendsHeader } from "./friends-header";
import { GroupBackButton } from "./group-navigation";
import { GroupDetailSkeleton, GroupListSkeleton } from "./group-skeletons";
import { FriendsListSkeleton, PeopleSkeletons } from "./people-skeletons";
import { TextPlaceholder } from "./social-placeholder";
import { ProfilePageSkeleton } from "./user-profile-skeleton";
import { VisibilityLineSkeleton } from "./visibility-line";
import styles from "./friends-tab.module.css";
import groupStyles from "./group-detail.module.css";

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
        <>
          <VisibilityLineSkeleton />
          <FriendsDirectorySkeleton isSummaryPending />
        </>
      )}
    </section>
  );
}

export function GroupsPanelSkeleton({ groupLocation, incomingInvitations }: {
  groupLocation: GroupLocation;
  incomingInvitations?: number;
}) {
  if (groupLocation.groupId) {
    return (
      <div className={groupStyles.screen}>
        <div inert aria-hidden="true"><GroupBackButton /></div>
        <GroupDetailSkeleton section={groupLocation.section} />
      </div>
    );
  }
  return (
    <section className={groupStyles.screen}>
      <div inert aria-hidden="true" className={groupStyles.bar}>
        <TextPlaceholder width="4em" />
        <button type="button">＋ 새 그룹</button>
      </div>
      <GroupListSkeleton invitationCount={incomingInvitations} />
    </section>
  );
}

export function FriendsDirectorySkeleton({ incomingRequests = 0, isSummaryPending, children }: {
  incomingRequests?: number;
  isSummaryPending: boolean;
  children?: ReactNode;
}) {
  const hasRequests = incomingRequests > 0;
  return <>
    <div inert aria-hidden="true" className={styles.toolbar}>
      <div className={styles.search}>
        <Search size={18} />
        <input readOnly placeholder="닉네임으로 친구 찾기" />
        <button type="button">검색</button>
      </div>
    </div>
    {children}
    {isSummaryPending ? <FriendsListSkeleton /> : (
      <section className={hasRequests ? styles.requestList : undefined} aria-busy="true">
        <h2 className={styles.sectionLabel}>
          {hasRequests ? <>받은 요청 <span>{incomingRequests}</span></> : "친구"}
        </h2>
        <PeopleSkeletons tab={hasRequests ? "incoming" : "friends"} count={hasRequests ? Math.min(incomingRequests, 10) : 4} />
      </section>
    )}
  </>;
}

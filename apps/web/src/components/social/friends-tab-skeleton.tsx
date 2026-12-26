import { Search } from "lucide-react";
import type { GroupLocation } from "@/lib/group-navigation";
import { FriendsHeader } from "./friends-header";
import { GroupBackButton } from "./group-navigation";
import { GroupDetailSkeleton, GroupListSkeleton } from "./group-skeletons";
import { FriendsListSkeleton } from "./people-skeletons";
import { TextPlaceholder } from "./social-placeholder";
import styles from "./friends-tab.module.css";
import groupStyles from "./group-detail.module.css";

export function FriendsTabSkeleton({ groupLocation }: { groupLocation?: GroupLocation | null }) {
  if (groupLocation?.groupId) {
    return (
      <section className={styles.page}>
        <div className={groupStyles.screen}>
          <div inert aria-hidden="true"><GroupBackButton /></div>
          <GroupDetailSkeleton section={groupLocation.section} />
        </div>
      </section>
    );
  }

  return (
    <section className={styles.page}>
      <div inert aria-hidden="true">
        <FriendsHeader selectedMenu={groupLocation ? "groups" : "friends"} />
      </div>
      {groupLocation ? (
        <section className={groupStyles.screen}>
          <div inert aria-hidden="true" className={groupStyles.bar}>
            <TextPlaceholder width="4em" />
            <button type="button">＋ 새 그룹</button>
          </div>
          <GroupListSkeleton />
        </section>
      ) : (
        <>
          <div inert aria-hidden="true" className={styles.toolbar}>
            <div className={styles.search}>
              <Search size={18} />
              <input readOnly placeholder="닉네임으로 친구 찾기" />
              <button type="button">검색</button>
            </div>
          </div>
          <FriendsListSkeleton />
        </>
      )}
    </section>
  );
}

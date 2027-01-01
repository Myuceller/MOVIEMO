"use client";

import { useI18n } from "@moviemo/i18n/client";
import type { SocialTab } from "@moviemo/types";
import { AvatarPlaceholder, LoadingRegion, TextPlaceholder } from "./social-placeholder";
import styles from "./friends-tab.module.css";

function FriendshipPlaceholder({ tab }: { tab: SocialTab }) {
  if (tab === "friends") {
    return <span className={styles.state}><TextPlaceholder width="3em" /></span>;
  }
  return (
    <div className={styles.actions}>
      {tab === "outgoing" && <span className={styles.state}><TextPlaceholder width="4em" /></span>}
      <span className={styles.actionPlaceholder} />
      {tab === "incoming" && <span className={styles.actionPlaceholder} />}
    </div>
  );
}

export function PeopleSkeletons({ tab, count = 4, label = "친구 정보를 불러오는 중" }: {
  tab: SocialTab;
  count?: number;
  label?: string;
}) {
  const { t } = useI18n();
  return (
    <LoadingRegion label={t(label)}>
      <div className={styles.people}>
        {Array.from({ length: count }, (_, index) => (
          <div key={index} className={styles.person}>
            <div className={styles.identity}>
              <AvatarPlaceholder />
              <span>
                <strong><TextPlaceholder width="5em" /></strong>
                <small><TextPlaceholder width="8em" /></small>
              </span>
            </div>
            <FriendshipPlaceholder tab={tab} />
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}

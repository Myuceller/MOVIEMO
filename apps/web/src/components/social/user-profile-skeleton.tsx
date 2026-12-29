"use client";

import { useI18n } from "@moviemo/i18n/client";
import { BackIcon } from "@/components/ui/back-icon";
import shimmer from "@/components/ui/content-skeleton.module.css";
import { AvatarPlaceholder, LoadingRegion, TextPlaceholder } from "./social-placeholder";
import styles from "./friend-profile.module.css";
import social from "./friends-tab.module.css";

export function ProfilePageSkeleton({ onBack }: { onBack?: () => void }) {
  const { t } = useI18n();
  return (
    <div className={styles.page}>
      <div className={styles.top}>
        <button type="button" className={styles.back} disabled={!onBack} onClick={onBack}><BackIcon /> {" "}{t("친구")}</button>
      </div>
      <UserProfileSkeleton />
    </div>
  );
}

export function UserProfileSkeleton() {
  const { t } = useI18n();
  return (
    <LoadingRegion label={t("프로필을 불러오는 중")}>
      <header className={styles.who}>
        <AvatarPlaceholder large />
        <h1><TextPlaceholder width="5em" /></h1>
        <p className={styles.achievementTitle}><TextPlaceholder width="6em" /></p>
        <p className={styles.friendCount}><TextPlaceholder width="4em" /></p>
        <span className={styles.friendState}><TextPlaceholder width="3em" /></span>
        <span className={social.report}><TextPlaceholder width="4em" /></span>
      </header>
      <dl className={styles.stats}>
        <div><dd><TextPlaceholder width="2em" /></dd><dt>{t("평가한 영화")}</dt></div>
        <div><dd><TextPlaceholder width="2em" /></dd><dt>{t("작성한 리뷰")}</dt></div>
      </dl>
      <div className={styles.sectionHead}>
        <h2><TextPlaceholder width="5em" /></h2>
        <button type="button" disabled><TextPlaceholder width="4em" /></button>
      </div>
      <div className={styles.posters}>
        {[0, 1, 2, 3].map(index => <span className={`${styles.pendingPoster} ${shimmer.block}`} key={index} />)}
      </div>
    </LoadingRegion>
  );
}

export function ProfileRecordsSkeleton() {
  const { t } = useI18n();
  return (
    <LoadingRegion label={t("기록을 불러오는 중")}>
      {[0, 1].map(index => (
        <article className={styles.record} key={index}>
          <div className={styles.recordFilm}>
            <span className={`${styles.pendingPoster} ${shimmer.block}`} />
            <span>
              <strong><TextPlaceholder width="7em" /></strong>
              <small><TextPlaceholder width="5em" /></small>
            </span>
          </div>
        </article>
      ))}
    </LoadingRegion>
  );
}

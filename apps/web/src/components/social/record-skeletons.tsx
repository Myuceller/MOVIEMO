import shimmer from "@/components/ui/content-skeleton.module.css";
import { AvatarPlaceholder, LoadingRegion, TextPlaceholder } from "./social-placeholder";
import styles from "./friends-tab.module.css";

export function RecordPlaceholder({ inProfile, isOwnProfile }: {
  inProfile?: boolean;
  isOwnProfile?: boolean;
}) {
  return (
    <article className={styles.record}>
      {!isOwnProfile && (
        <div className={styles.recordHeader}>
          {!inProfile && (
            <div className={styles.recordOwner}>
              <AvatarPlaceholder />
              <strong><TextPlaceholder width="5em" /></strong>
              <time><TextPlaceholder width="6em" /></time>
            </div>
          )}
          <span className={styles.report}><TextPlaceholder width="3em" /></span>
        </div>
      )}
      <div className={styles.film}>
        <span className={`${shimmer.block} ${styles.recordPoster}`} />
        <div className={styles.recordDetails}>
          <span className={styles.title}><TextPlaceholder width="7em" /></span>
          <small><TextPlaceholder width="3em" /></small>
          <span className={styles.rating}><TextPlaceholder width="3em" /></span>
        </div>
      </div>
      <p className={styles.review}><TextPlaceholder width="76%" /></p>
    </article>
  );
}

export function RecordSkeletons({ count, label }: { count: number; label: string }) {
  return (
    <LoadingRegion label={label}>
      <div className={styles.recordGrid}>
        {Array.from({ length: count }, (_, index) => <RecordPlaceholder key={index} />)}
      </div>
    </LoadingRegion>
  );
}

import { RecordPlaceholder } from "./record-skeletons";
import { AvatarPlaceholder, LoadingRegion, TextPlaceholder } from "./social-placeholder";
import styles from "./friends-tab.module.css";

export function UserProfileSkeleton({ isOwnProfile, canViewCollection = true }: {
  isOwnProfile?: boolean;
  canViewCollection?: boolean;
}) {
  return (
    <LoadingRegion label="프로필을 불러오는 중">
      <div className={styles.profile}>
        <AvatarPlaceholder large />
        <h2><TextPlaceholder width="6em" /></h2>
        <span><TextPlaceholder width="7em" /></span>
        <p><TextPlaceholder width="5em" /></p>
        {!isOwnProfile && (
          <>
            <div className={styles.actions}>
              <span className={styles.state}><TextPlaceholder width="3em" /></span>
              <span className={styles.actionPlaceholder} />
            </div>
            <span className={styles.report}><TextPlaceholder width="5em" /></span>
          </>
        )}
      </div>
      {canViewCollection ? (
        <>
          <div className={styles.counts}>
            <span>평가한 영화 <b><TextPlaceholder width="2em" /></b></span>
            <span>작성한 리뷰 <b><TextPlaceholder width="2em" /></b></span>
          </div>
          <div className={styles.profileRecords}>
            <RecordPlaceholder inProfile isOwnProfile={isOwnProfile} />
          </div>
        </>
      ) : (
        <p className={styles.private}><TextPlaceholder width="12em" /></p>
      )}
    </LoadingRegion>
  );
}

import type { ReactNode } from "react";
import styles from "./recommendation-page.module.css";

export function RecommendationHeader({ children }: { children: ReactNode }) {
  return <header className={styles.combinedHeader}>
    <h1>오늘은 이 영화<br />어때요?</h1>
    {children}
  </header>;
}

// Only the heading is common to guests and members until the session resolves.
export function RecommendationSessionSkeleton() {
  return <div className={styles.page} aria-busy="true">
    <div className={styles.sessionSpotlight}>
      <RecommendationHeader>
        <p className={styles.lead} aria-hidden="true"><span className={styles.pendingLine} /></p>
      </RecommendationHeader>
      <span className={`${styles.pill} ${styles.firstRecord}`} aria-hidden="true" />
    </div>
  </div>;
}

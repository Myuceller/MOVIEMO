import type { CSSProperties, ReactNode } from "react";
import { themes, type ThemeKey } from "@/lib/scene-model";
import app from "./moviemo.module.css";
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

// No recommendation data or tab controls are needed for an empty archive.
export function FirstRecordPrompt({ onRecord }: { onRecord: () => void }) {
  return <div className={styles.page}>
    <div className={styles.spotlight}>
      <RecommendationHeader>
        <p className={styles.lead}>본 영화를 기록하면 취향에 맞춰 골라드려요.</p>
      </RecommendationHeader>
      <button type="button" className={`${styles.pill} ${styles.firstRecord}`} onClick={onRecord}>첫 영화 기록하기</button>
    </div>
  </div>;
}

/** Keep the same tabs in place while the interactive page loads. */
export function CategoryTabs({ selected, onSelect }: {
  selected: ThemeKey | null;
  onSelect?: (category: ThemeKey | null) => void;
}) {
  const tabs = [{ key: null, label: "전체" }, ...themes];
  const selectedIndex = tabs.findIndex(tab => tab.key === selected);
  return <nav className={styles.tabs} aria-label="추천 항목">
    {tabs.map(tab => <button
      type="button"
      key={tab.key ?? "all"}
      disabled={!onSelect}
      aria-pressed={selected === tab.key}
      onClick={() => onSelect?.(tab.key)}
    >
      {tab.label}
    </button>)}
    <i className={styles.tabLine} style={{ "--tab-index": selectedIndex } as CSSProperties} aria-hidden="true" />
  </nav>;
}

export function RecommendationHeroSkeleton() {
  return <div className={styles.hero} role="status">
    <span className="sr-only">영화를 고르는 중이에요</span>
    <div className={styles.heroPoster} aria-hidden="true" />
    <div className={styles.heroText} aria-hidden="true">
      <span className={styles.tags}><span className={styles.pendingTag} /></span>
      <span className={`${app.bookmark} ${styles.heroBookmark}`} />
      <div className={styles.pendingTitle} />
      <div className={styles.meta}><span className={styles.pendingLine} /></div>
      <div className={styles.reason}><span className={styles.pendingLine} /></div>
      <div className={styles.pendingSynopsis} />
      <span className={styles.save} />
    </div>
  </div>;
}

export function RecommendationRowsSkeleton({ count }: { count: number }) {
  return (
    <div role="status" aria-label="추천 영화를 불러오는 중" aria-busy="true">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className={styles.rowItem} aria-hidden="true">
          <div className={styles.row}>
            <span className={styles.rowPoster} />
            <span className={styles.rowText}>
              <span className={styles.tags}><span className={styles.pendingTag} /></span>
              <strong className={styles.pendingTitle} />
              <span className={`${styles.reason} ${styles.pendingLine}`} />
            </span>
          </div>
          <span className={app.bookmark} />
        </div>
      ))}
    </div>
  );
}

export function RecommendationListSkeleton() {
  return <section>
    <div className={styles.sectionHeading}><h2>취향에 맞는 영화</h2></div>
    <RecommendationRowsSkeleton count={4} />
  </section>;
}

export function RecommendationPageSkeleton() {
  return <div className={styles.page} aria-busy="true">
    <div className={styles.spotlight}>
      <div className={styles.topStack}>
        <div>
          <RecommendationHeader>
            <p className={styles.lead} aria-hidden="true"><span className={styles.pendingLine} /></p>
          </RecommendationHeader>
          <RecommendationHeroSkeleton />
        </div>
      </div>
    </div>
    <CategoryTabs selected={null} />
    <div className={styles.tabPane}><RecommendationListSkeleton /></div>
  </div>;
}

import type { ReactNode, Ref } from "react";
import styles from "./discovery-page-frame.module.css";
import workspace from "./scenelog.module.css";

interface DiscoveryPageFrameProps {
  children: ReactNode;
  enabled: boolean;
  listRef: Ref<HTMLElement>;
  loadingSlots: number;
  feedback?: ReactNode;
}

export function DiscoveryPageFrame({
  children,
  enabled,
  listRef,
  loadingSlots,
  feedback,
}: DiscoveryPageFrameProps) {
  if (!enabled) return <div className={workspace.movieGrid}>{children}</div>;

  const isLoadingPage = loadingSlots > 0;
  const gridClass = `${workspace.movieGrid} ${styles.grid}`;

  return <>
    {isLoadingPage && <span role="status" className="sr-only">영화 목록을 불러오고 있어요.</span>}
    <section ref={listRef} className={styles.frame} aria-label="영화 목록" tabIndex={-1} aria-busy={isLoadingPage}>
      {isLoadingPage && (
        <div className={gridClass} aria-hidden="true" data-skeleton="visible">
          {Array.from({ length: loadingSlots }, (_, index) => (
            <div key={index} className={workspace.movieCard}>
              <span className={`${workspace.posterButton} ${styles.posterPlaceholder}`} />
              <div className={`${workspace.movieTitle} ${styles.titlePlaceholder}`} />
              <p className={styles.metadataPlaceholder} />
            </div>
          ))}
        </div>
      )}
      {feedback}
      {!isLoadingPage && !feedback && <div className={gridClass}>{children}</div>}
    </section>
  </>;
}

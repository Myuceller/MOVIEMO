import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useState, type ReactNode, type RefObject } from "react";
import styles from "./discovery-page-frame.module.css";
import workspace from "./moviemo.module.css";

interface DiscoveryPageFrameProps {
  children: (showArtwork: boolean) => ReactNode;
  deferArtwork: boolean;
  wasApproached: RefObject<boolean>;
  enabled: boolean;
  listRef: RefObject<HTMLElement | null>;
  loadingSlots: number;
  feedback?: ReactNode;
}

export function DiscoveryPageFrame({
  children,
  deferArtwork,
  wasApproached,
  enabled,
  listRef,
  loadingSlots,
  feedback,
}: DiscoveryPageFrameProps) {
  const { t } = useI18n();
  // Keep the buttons, labels and card geometry available before the first scroll.
  // Only the grid needs to update when the live catalog approaches the viewport.
  // Back can restore the scroll position before the next observer notification.
  const [hasApproached, setHasApproached] = useState(() => wasApproached.current || typeof IntersectionObserver === "undefined");
  const showArtwork = !deferArtwork || hasApproached;

  useEffect(() => {
    const list = listRef.current;
    if (showArtwork || !list) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      wasApproached.current = true;
      setHasApproached(true);
    }, { rootMargin: "320px 0px" });
    observer.observe(list);
    return () => observer.disconnect();
  }, [listRef, showArtwork, wasApproached]);

  if (!enabled) return <div className={workspace.movieGrid}>{children(true)}</div>;

  const isLoadingPage = loadingSlots > 0;
  const gridClass = `${workspace.movieGrid} ${styles.grid}`;

  return <>
    {isLoadingPage && <span role="status" className="sr-only">{t("영화 목록을 불러오고 있어요.")}</span>}
    <section ref={listRef} className={styles.frame} aria-label={t("영화 목록")} tabIndex={-1} aria-busy={isLoadingPage}>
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
      {!isLoadingPage && !feedback && <div className={gridClass}>{children(showArtwork)}</div>}
    </section>
  </>;
}

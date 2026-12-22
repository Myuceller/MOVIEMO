"use client";

import { useSyncExternalStore } from "react";
import app from "./moviemo.module.css";
import hero from "./taste-hero.module.css";
import figure from "./glass-figure.module.css";
import styles from "./workspace-skeleton.module.css";
import { RecommendationPageSkeleton } from "./recommendation-layout";
import { WorkspaceHeader, WorkspaceFooter } from "./workspace-shell";
import { readView, subscribeView, navigateWorkspace, type View } from "./workspace-navigation";

const headings = {
  diary: <>달력에 남은 <em>장면들.</em></>,
  collection: <>나의 영화 <em>컬렉션.</em></>,
  friends: <>친구들의 장면</>,
  print: <>취향을 한 장에. <em>Print it.</em></>,
};

/** Session and workspace module loading share the same geometry as the ready screen. */
export function WorkspaceLoading() {
  const view = useSyncExternalStore(subscribeView, readView, () => "discover" as View);
  return (
    <div className={app.app}>
      <WorkspaceHeader
        user={null}
        view={view}
        navigate={navigateWorkspace}
        onOpenCollectionRecords={() => navigateWorkspace("collection")}
        socialSummary={{ incomingRequests: 0, incomingGroupInvitations: 0 }}
        accountLoading
      />
      <WorkspaceSkeleton view={view} />
      <WorkspaceFooter />
    </div>
  );
}

/** Reuse the real page geometry; only pending content is a placeholder. */
export function WorkspaceSkeleton({ view }: { view: View }) {
  if (view === "themes") {
    return <main id="main" className={app.main} aria-busy="true">
      <section className={app.pageSection}>
        <RecommendationPageSkeleton />
      </section>
    </main>;
  }

  const hasArchiveHeading = view === "diary" || view === "collection" || view === "print";
  return <main id="main" className={app.main} aria-busy="true">
    <p className="sr-only" role="status">기록을 불러오는 중입니다.</p>
    {view === "discover" ? <section className={hero.hero} aria-hidden="true">
      <div className={hero.title}>
        <p className={hero.eyebrow}><span className={styles.eyebrow} /></p>
        <h1><span className={styles.titleLine} /><br /><span className={styles.titleShort} /></h1>
      </div>
      <div className={figure.wrap}><div className={figure.stage + " " + styles.figure} /></div>
      <div className={hero.actions}>
        <span className={hero.primary + " " + styles.action} />
        <span className={hero.monthLink + " " + styles.month} />
      </div>
    </section> : <section className={app.pageSection}>
      <div className={app.pageHeading}>
        <div>
          {hasArchiveHeading && <p className={app.eyebrow} aria-hidden="true"><span className={styles.eyebrow} /></p>}
          <h1>{headings[view]}</h1>
          {hasArchiveHeading && <p aria-hidden="true"><span className={styles.headingDescription} /></p>}
        </div>
      </div>
      <div className={styles.pendingRows} aria-hidden="true"><span /><span /></div>
    </section>}
  </main>;
}

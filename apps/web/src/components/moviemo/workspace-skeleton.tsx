"use client";

import { memo, useSyncExternalStore } from "react";
import app from "./workspace-shell.module.css";
import hero from "./taste-hero.module.css";
import figure from "./glass-figure.module.css";
import styles from "./workspace-skeleton.module.css";
import { CollectionSkeleton, PrintRoomSkeleton } from "./archive-skeletons";
import { RecommendationPageSkeleton, RecommendationSessionSkeleton } from "./recommendation-layout";
import { GuestNotice, WorkspaceHeader, WorkspaceFooter } from "./workspace-shell";
import { readView, subscribeView, navigateWorkspace, type View } from "./workspace-navigation";

const headings = {
  diary: <>달력에 남은 <em>장면들.</em></>,
  friends: <>친구들의 장면</>,
};

/** Session and workspace module loading share the same geometry as the ready screen. */
export const WorkspaceLoading = memo(function WorkspaceLoading() {
  // A fragment is not included in the server request. Leave navigation neutral
  // until the browser can select the correct tab.
  const view = useSyncExternalStore<View | null>(subscribeView, readView, () => null);
  return (
    <div className={app.app + " " + styles.loading}>
      <div className={app.viewportFrame}>
        <WorkspaceHeader
          user={null}
          view={view}
          navigate={navigateWorkspace}
          onOpenCollectionRecords={() => navigateWorkspace("collection")}
          socialSummary={{ incomingRequests: 0, incomingGroupInvitations: 0 }}
          accountLoading
        />
        {view !== "themes" && <GuestNotice pending />}
        <WorkspaceSkeleton view={view ?? "discover"} checkingSession />
      </div>
      <WorkspaceFooter />
    </div>
  );
});

/** Reuse the real page geometry; only pending content is a placeholder. */
export function WorkspaceSkeleton({ view, checkingSession = false }: { view: View; checkingSession?: boolean }) {
  return (
    <main id="main" className={app.main} aria-busy="true">
      <p className="sr-only" role="status">기록을 불러오는 중입니다.</p>
      <PendingView view={view} checkingSession={checkingSession} />
    </main>
  );
}

function PendingView({ view, checkingSession }: { view: View; checkingSession: boolean }) {
  if (view === "print") return <PrintRoomSkeleton />;
  if (view === "collection") return <CollectionSkeleton />;
  if (view === "themes") {
    return (
      <section className={app.pageSection}>
        {checkingSession ? <RecommendationSessionSkeleton /> : <RecommendationPageSkeleton />}
      </section>
    );
  }
  if (view === "discover") {
    return <section className={hero.hero + " " + styles.discover} aria-hidden="true">
      <div className={hero.title}>
        <p className={hero.eyebrow}><span className={styles.eyebrow} /></p>
        <h1><span className={styles.titleLine} /><br /><span className={styles.titleShort} /></h1>
      </div>
      <div className={figure.wrap}>
        <div className={figure.stage}>
          <div className={figure.poster} />
        </div>
      </div>
      <div className={hero.actions}>
        <span className={hero.primary + " " + styles.action} />
        <span className={hero.monthLink + " " + styles.month} />
      </div>
    </section>;
  }

  return (
    <section className={app.pageSection}>
      <div className={app.pageHeading}>
        <div>
          {view === "diary" && <p className={app.eyebrow} aria-hidden="true"><span className={styles.eyebrow} /></p>}
          <h1>{headings[view]}</h1>
          {view === "diary" && <p aria-hidden="true"><span className={styles.headingDescription} /></p>}
        </div>
      </div>
      <div className={styles.pendingRows} aria-hidden="true"><span /><span /></div>
    </section>
  );
}

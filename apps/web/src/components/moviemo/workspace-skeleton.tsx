"use client";

import { useSyncExternalStore } from "react";
import app from "./moviemo.module.css";
import hero from "./taste-hero.module.css";
import figure from "./glass-figure.module.css";
import styles from "./workspace-skeleton.module.css";
import { RecommendationPageSkeleton, RecommendationSessionSkeleton } from "./recommendation-layout";
import { WorkspaceHeader, WorkspaceFooter } from "./workspace-shell";
import { readView, subscribeView, navigateWorkspace, type View } from "./workspace-navigation";
import { readCollectionViewFromUrl } from "@/lib/collection-navigation";
import { readDiaryMonthFromUrl } from "@/lib/diary-navigation";
import { getTodayInSeoul } from "@/lib/scene-model";
import { FriendsSessionSkeleton } from "@/components/social/friends-header";
import { CollectionHeader, collectionTabs, DiaryHeader } from "./archive-headers";
import { FilmListsSkeleton, PrintRoomSkeleton, TierListsSkeleton, VhsArchiveSkeleton } from "./archive-skeletons";
import { FilmCalendar } from "./film-calendar";

/** Session and workspace module loading share the same geometry as the ready screen. */
export function WorkspaceLoading() {
  // The server cannot know which fragment the browser will open.
  const view = useSyncExternalStore<View | null>(subscribeView, readView, () => null);
  return (
    <div className={app.app}>
      <div className={app.viewportFrame}>
        <WorkspaceHeader
          user={null}
          view={view}
          navigate={navigateWorkspace}
          onOpenCollectionRecords={() => navigateWorkspace("collection")}
          socialSummary={{ incomingRequests: 0, incomingGroupInvitations: 0 }}
          accountLoading
        />
        <WorkspaceSkeleton view={view ?? "discover"} checkingSession />
      </div>
      <WorkspaceFooter />
    </div>
  );
}

interface PendingViewProps {
  view: View;
  checkingSession?: boolean;
  month?: string;
  collectionView?: string;
}

export function WorkspaceSkeleton(props: PendingViewProps) {
  return <main id="main" className={app.main} aria-busy="true">
    <p className="sr-only" role="status">기록을 불러오는 중입니다.</p>
    <PendingView {...props} />
  </main>;
}

function PendingView({ view, month, collectionView, checkingSession }: PendingViewProps) {
  if (view === "print") return <PrintRoomSkeleton />;
  if (view === "friends") return <FriendsSessionSkeleton />;
  if (view === "themes") {
    return (
      <section className={app.pageSection}>
        {checkingSession ? <RecommendationSessionSkeleton /> : <RecommendationPageSkeleton />}
      </section>
    );
  }
  if (view === "diary") {
    const selectedMonth = month ?? readDiaryMonthFromUrl(new URL(window.location.href), getTodayInSeoul().slice(0, 7));
    return <section className={app.pageSection} aria-hidden="true">
      <DiaryHeader month={selectedMonth} />
      <FilmCalendar month={selectedMonth} pending />
    </section>;
  }
  if (view === "collection") {
    const selectedView = collectionView ?? readCollectionViewFromUrl(new URL(window.location.href), collectionTabs.map(tab => tab.id));
    return <section className={app.pageSection}>
      <CollectionHeader view={selectedView} />
      {selectedView === "vhs" && <VhsArchiveSkeleton />}
      {selectedView === "lists" && <FilmListsSkeleton />}
      {selectedView === "tier" && <TierListsSkeleton />}
    </section>;
  }

  return <section className={hero.hero + " " + styles.discover} aria-hidden="true">
    <div className={hero.title}>
      <p className={hero.eyebrow}><span className={styles.eyebrow} /></p>
      <h1><span className={styles.titleLine} /><br /><span className={styles.titleShort} /></h1>
    </div>
    <div className={figure.wrap}>
      <div className={figure.stage}>
        <div className={figure.poster} />
      </div>
      <span className={figure.trigger}><span className={styles.triggerLine} /></span>
    </div>
    <div className={hero.actions}>
      <span className={hero.primary + " " + styles.action} />
      <span className={hero.monthLink + " " + styles.month} />
    </div>
  </section>;
}

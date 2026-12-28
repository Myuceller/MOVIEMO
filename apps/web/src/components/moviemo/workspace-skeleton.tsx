"use client";

import dynamic from "next/dynamic";
import { memo, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import app from "./workspace-shell.module.css";
import hero from "./taste-hero.module.css";
import figure from "./glass-figure.module.css";
import styles from "./workspace-skeleton.module.css";
import { parseGroupLocation, parseProfileLocation, readLocationHash, subscribeToLocation } from "@/lib/group-navigation";
import { readDiaryMonthFromUrl } from "@/lib/diary-navigation";
import { getTodayInSeoul } from "@/lib/scene-model";
import { readCollectionViewFromUrl } from "@/lib/collection-navigation";
import { readListLocation } from "@/lib/list-navigation";
import { DiscoveryPlaceholder } from "./list-discovery-loading";
import { PublicCommunitySkeleton } from "@/components/public/public-community-skeleton";
import { collectionTabs } from "./collection-frame";
import { CollectionSkeleton, DiarySkeleton, PrintRoomSkeleton } from "./archive-skeletons";
import { RecommendationPageSkeleton, RecommendationSessionSkeleton } from "./recommendation-layout";
import { GuestNotice, WorkspaceHeader, WorkspaceFooter } from "./workspace-shell";
import { readView, subscribeView, navigateWorkspace, type View } from "./workspace-navigation";

// 그룹·프로필의 로딩 레이아웃은 회원이 친구 탭을 열 때만 필요하다.
const FriendsTabSkeleton = dynamic(() => import("@/components/social/friends-tab-skeleton").then(module => module.FriendsTabSkeleton));

export function FriendsWorkspaceSkeleton() {
  const hash = useSyncExternalStore(subscribeToLocation, readLocationHash, () => "");
  return <FriendsTabSkeleton groupLocation={parseGroupLocation(hash)} profileId={parseProfileLocation(hash)} />;
}

/** Session and workspace module loading share the same geometry as the ready screen. */
export const WorkspaceLoading = memo(function WorkspaceLoading({ isMember }: { isMember?: boolean }) {
  // A fragment is not included in the server request. Leave navigation neutral
  // until the browser can select the correct tab.
  const view = useSyncExternalStore<View | null>(subscribeView, readView, () => null);
  const shell = useRef<HTMLDivElement>(null);

  // The interactive header replaces this one when the workspace module arrives.
  // Preserve a keyboard user's focused tab even if Enter lands during that swap.
  useLayoutEffect(() => {
    const loadingShell = shell.current;
    return () => {
      const link = document.activeElement;
      if (!(link instanceof HTMLAnchorElement) || !loadingShell?.contains(link) || !link.closest("nav")) return;
      const href = link.getAttribute("href");
      queueMicrotask(() => {
        if (link.isConnected || document.activeElement !== document.body) return;
        const tabs = document.querySelectorAll<HTMLAnchorElement>('nav[aria-label="주 메뉴"] a');
        Array.from(tabs).find(tab => tab.getAttribute("href") === href)?.focus({ preventScroll: true });
      });
    };
  }, []);

  return (
    <div ref={shell} className={app.app + " " + styles.loading}>
      <div
        className={app.viewportFrame}
        data-initial={view === null || undefined}
        data-themes={view === "themes" || undefined}
      >
        <WorkspaceHeader
          user={null}
          view={view}
          navigate={navigateWorkspace}
          onOpenCollectionRecords={() => navigateWorkspace("collection")}
          socialSummary={{ incomingRequests: 0, incomingGroupInvitations: 0 }}
          accountLoading
        />
        <GuestNotice pending />
        <PendingMain>
          {(view === null || view === "themes") && (
            <section className={app.pageSection + " " + styles.themes}>
              <RecommendationSessionSkeleton />
            </section>
          )}
          {view !== "themes" && <InitialView view={view ?? "discover"} isMember={isMember} />}
        </PendingMain>
      </div>
      <WorkspaceFooter />
    </div>
  );
});

function PendingMain({ children }: { children: ReactNode }) {
  return (
    <main id="main" className={app.main} aria-busy="true">
      <p className="sr-only" role="status">기록을 불러오는 중입니다.</p>
      {children}
    </main>
  );
}

// 세션 확인 중에도 현재 주소가 가리키는 월, 컬렉션 탭, 그룹 상세를 유지한다.
function InitialView({ view, isMember }: { view: View; isMember?: boolean }) {
  const href = useSyncExternalStore(subscribeToLocation, () => window.location.href, () => "");
  const location = href ? new URL(href) : null;
  if (location && readListLocation(location.hash)) return <DiscoveryPlaceholder />;
  if (view === "friends") {
    const hasSession = isMember ?? (location && document.querySelector("script[data-saved-session]"));
    return hasSession ? <FriendsWorkspaceSkeleton /> : <PublicCommunitySkeleton />;
  }
  if (view === "diary" && location) {
    const month = readDiaryMonthFromUrl(location, getTodayInSeoul().slice(0, 7));
    return <DiarySkeleton month={month} />;
  }
  if (view === "collection" && location) {
    const selected = readCollectionViewFromUrl(location, collectionTabs.map(tab => tab.id));
    return <CollectionSkeleton view={selected} />;
  }
  return <PendingView view={view} />;
}

interface PendingViewProps {
  view: View;
  month?: string;
  collectionView?: string;
}

export function WorkspaceSkeleton(props: PendingViewProps) {
  const hash = useSyncExternalStore(subscribeToLocation, () => window.location.hash, () => "");
  if (readListLocation(hash)) return <PendingMain><DiscoveryPlaceholder /></PendingMain>;
  return <PendingMain><PendingView {...props} /></PendingMain>;
}

function PendingView({ view, month, collectionView }: PendingViewProps) {
  if (view === "print") return <PrintRoomSkeleton />;
  if (view === "diary") return <DiarySkeleton month={month ?? getTodayInSeoul().slice(0, 7)} />;
  if (view === "collection") return <CollectionSkeleton view={collectionView ?? "vhs"} />;
  if (view === "friends") return <FriendsWorkspaceSkeleton />;
  if (view === "themes") {
    return (
      <section className={app.pageSection}>
        <RecommendationPageSkeleton />
      </section>
    );
  }
  return <DiscoveryHeroSkeleton />;
}

export function DiscoveryHeroSkeleton() {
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

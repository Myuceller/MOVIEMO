"use client";

import { useI18n } from "@moviemo/i18n/client";
import dynamic from "next/dynamic";
import { memo, Suspense, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import app from "./workspace-shell.module.css";
import hero from "./taste-hero.module.css";
import figure from "./glass-figure.module.css";
import styles from "./workspace-skeleton.module.css";
import { parseGroupLocation, parseProfileLocation, readLocationHash, subscribeToLocation } from "@/lib/group-navigation";
import { readListLocation } from "@/lib/list-navigation";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { RecommendationSessionSkeleton } from "./recommendation-heading";
import { GuestNotice, WorkspaceHeader, WorkspaceFooter } from "./workspace-shell";
import { loadFriendsTab, loadPublicCommunity, loadWorkspaceModule } from "./workspace-tab-modules";
import { readView, subscribeView, navigateWorkspace, type View } from "./workspace-navigation";

// 첫 HTML에는 주소 해시를 확인하기 전에도 표시할 수 있는 화면만 포함한다.
const DiscoveryPlaceholder = dynamic(() => loadWorkspaceModule().then(module => module.DiscoveryPlaceholder));
const ArchivePlaceholder = dynamic(() => loadWorkspaceModule().then(module => module.ArchivePlaceholder));
function PendingCommunity() {
  return <div className={styles.pendingView}><LoadingIndicator compact /></div>;
}

export const PublicCommunitySkeleton = dynamic(
  () => loadPublicCommunity().then(module => module.PublicCommunitySkeleton),
  { loading: PendingCommunity },
);
const FriendsTabSkeleton = dynamic(() => loadFriendsTab().then(module => module.FriendsTabSkeleton), {
  loading: PendingCommunity,
});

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
        const tabs = document.querySelectorAll<HTMLAnchorElement>('nav[data-main-nav] a');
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
  const { t } = useI18n();
  return (
    <main id="main" className={app.main} aria-busy="true">
      <p className="sr-only" role="status">{t("기록을 불러오는 중입니다.")}</p>
      {/* 탭의 로딩 화면을 받는 동안에도 메뉴가 바로 바뀌어야 한다. */}
      <Suspense fallback={<div className={styles.pendingView} aria-hidden="true"><LoadingIndicator compact /></div>}>
        {children}
      </Suspense>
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
  return <PendingView view={view} location={location} />;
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

function PendingView({ view, month, collectionView, location }: PendingViewProps & { location?: URL | null }) {
  if (view === "friends") return <FriendsWorkspaceSkeleton />;
  if (view === "discover") return <DiscoveryHeroSkeleton />;
  return <ArchivePlaceholder view={view} month={month} collectionView={collectionView} location={location} />;
}

export const discoveryPosterAttributes = { elementtiming: "discovery-poster" } as const;

export function DiscoveryHeroSkeleton() {
  return <section className={hero.hero + " " + styles.discover} aria-hidden="true">
      <div className={hero.title}>
        <p className={hero.eyebrow}><span className={styles.eyebrow} /></p>
        <h1><span className={styles.titleLine} /><br /><span className={styles.titleShort} /></h1>
      </div>
      <div className={figure.wrap}>
        <div className={figure.stage}>
          <div className={figure.poster} {...discoveryPosterAttributes} />
        </div>
      </div>
      <div className={hero.actions}>
        <span className={hero.primary + " " + styles.action} />
        <span className={hero.monthLink + " " + styles.month} />
      </div>
  </section>;
}

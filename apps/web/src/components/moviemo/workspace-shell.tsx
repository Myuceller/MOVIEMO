"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useState, useSyncExternalStore, type MouseEvent } from "react";
import { Printer, Search } from "lucide-react";
import type { User } from "@supabase/supabase-js";
import type { ArchiveMovie as Movie } from "@/lib/archive-movies";
import type { OwnProfile, SocialSummary } from "@/types/social";
import { AnalyticsPreferences } from "@/components/analytics/analytics-preferences";
import { AppearancePicker } from "@/components/appearance/appearance-picker";
import { RequestBadge } from "@/components/social/request-badge";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { readLocationHash, subscribeToLocation } from "@/lib/group-navigation";
import { loginHref, workspaceAuthReturnPath } from "@/lib/supabase/auth-return-path";
import { MainNav } from "./main-nav";
import { workspaceViews as views, type View } from "./workspace-navigation";
import styles from "./moviemo.module.css";

const AuthControls = dynamic(() => import("@/components/auth/auth-controls").then(module => module.AuthControls), {
  loading: () => <LoadingIndicator compact label="계정 확인 중…" />,
});
const GlobalSearch = dynamic(() => import("@/components/search/global-search").then(module => module.GlobalSearch), {
  loading: MovieSearchLink,
});
const UserProfileDialog = dynamic(() => import("@/components/social/user-profile-dialog").then(module => module.UserProfileDialog), {
  loading: () => <LoadingIndicator />,
});

function MovieSearchLink() {
  return <Link className={styles.printNav} href="/films" aria-label="영화 검색"><Search size={19} /></Link>;
}

export function WorkspaceHeader({
  user, view, navigate, onOpenCollectionRecords, stats, onRequestStats, onOpenMovie,
  profile, socialSummary, saving = false, accountLoading = false,
  collectionView = "vhs", diaryMonth, onGuestLogin,
}: {
  user: User | null;
  view: View | null;
  navigate: (view: View) => void;
  saving?: boolean;
  collectionView?: string;
  diaryMonth?: string;
  onOpenCollectionRecords: () => void;
  stats?: { ratedMovies: number; reviews: number };
  onRequestStats?: () => void;
  onOpenMovie?: (movie: Movie) => void;
  profile?: OwnProfile;
  socialSummary: SocialSummary;
  accountLoading?: boolean;
  onGuestLogin?: (sameTab: boolean) => string | null | undefined;
}) {
  const [profileId, setProfileId] = useState<string | null>(null);
  const { incomingRequests, incomingGroupInvitations } = socialSummary;
  const notificationCount = incomingRequests + incomingGroupInvitations;
  const locationHash = useSyncExternalStore(subscribeToLocation, readLocationHash, () => "");
  const guestLoginHref = loginHref(workspaceAuthReturnPath(locationHash, collectionView, diaryMonth));

  function handleGuestLogin(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 && event.button !== 1) return;
    const sameTab = !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0);
    const draftReturnPath = onGuestLogin?.(sameTab);
    if (draftReturnPath === null) {
      event.preventDefault();
      return;
    }
    if (!draftReturnPath) return;

    const destination = loginHref(draftReturnPath);
    if (sameTab) {
      event.preventDefault();
      window.location.assign(destination);
      return;
    }
    // The browser handles modifier and middle clicks using the prepared draft address.
    const link = event.currentTarget;
    link.setAttribute("href", destination);
    window.setTimeout(() => {
      if (link.getAttribute("href") === destination) link.setAttribute("href", guestLoginHref);
    }, 0);
  }

  return (
    <>
      <div className={styles.topLine}>
        <span>A PERSONAL FILM ARCHIVE.</span>
        <span>COLLECT SCENES. KEEP YOUR POINT OF VIEW.</span>
        <span>MY CLOUD ARCHIVE <i /></span>
      </div>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <a href="#discover" className={styles.logo} aria-label="무비모 홈" onClick={event => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            navigate("discover");
          }}>
            <span className={styles.logoMark}><i /><i /><i /><i /></span>무비모
          </a>
          <MainNav items={views} view={view ?? ""} navigate={navigate} extra={item => item.id === "friends" && notificationCount > 0 ? (
            <>
              <RequestBadge count={notificationCount} />
              {incomingRequests > 0 && <span className="sr-only">받은 친구 요청 {incomingRequests}개</span>}
              {incomingGroupInvitations > 0 && <span className="sr-only">받은 그룹 초대 {incomingGroupInvitations}개</span>}
            </>
          ) : null} />
          <div className={styles.headerActions}>
            <button className={`${styles.printNav} ${view === "print" ? styles.activePrintNav : ""}`} aria-label="프린트룸" onClick={() => navigate("print")}>
              <Printer size={17} /><span>프린트룸</span>
            </button>
            {user && onOpenMovie ? <GlobalSearch userId={user.id} onMovie={onOpenMovie} onUser={setProfileId} /> : <MovieSearchLink />}
            <AppearancePicker variant="icon" />
            <div className={styles.accountSlot}>
              {!user && accountLoading && <LoadingIndicator compact label="계정 확인 중…" />}
              {user && (
                <AuthControls
                  user={user}
                  profile={profile}
                  loading={accountLoading}
                  disabled={saving}
                  stats={stats}
                  onRequestStats={onRequestStats}
                  onOpenCollectionRecords={onOpenCollectionRecords}
                />
              )}
              {!user && !accountLoading && (
                <Link className={styles.blackButton} prefetch={false} href={guestLoginHref} onClick={handleGuestLogin} onAuxClick={handleGuestLogin}>
                  로그인
                </Link>
              )}
            </div>
          </div>
        </div>
      </header>
      {user && profileId && onOpenMovie && (
        <UserProfileDialog
          key={profileId}
          userId={user.id}
          profileId={profileId}
          onClose={() => setProfileId(null)}
          onMovie={onOpenMovie}
        />
      )}
    </>
  );
}

export function GuestNotice() {
  return (
    <p className={styles.guestNotice} data-guest-notice="">
      로그인 없이 둘러보세요. 별점과 감상 기록은 로그인 후 남길 수 있어요.{" "}
      <Link href="/" prefetch={false}>무비모 소개 ↗</Link>
    </p>
  );
}

export function WorkspaceFooter({ onDownloadBackup }: { onDownloadBackup?: () => void }) {
  return (
    <footer className={styles.footer}>
      <div>
        <strong>Moviemo</strong>
        <p>COLLECT SCENES.<span className={styles.sentenceGap} /> KEEP YOUR POINT OF VIEW.</p>
      </div>
      <div>
        <span>YOUR PERSONAL FILM ARCHIVE</span>
        <small>This product uses the TMDB API but is not endorsed or certified by TMDB.</small>
        <AnalyticsPreferences />
        <AppearancePicker />
      </div>
      <button type="button" className={styles.textButton} onClick={onDownloadBackup} disabled={!onDownloadBackup}>
        기록 백업 ↗
      </button>
    </footer>
  );
}

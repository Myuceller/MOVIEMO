"use client";

import { useI18n } from "@moviemo/i18n/client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useSyncExternalStore, type MouseEvent } from "react";
import { Printer, Search } from "lucide-react";
import type { User } from "@supabase/supabase-js";
import type { ArchiveMovie as Movie } from "@/lib/archive-movies";
import type { RecordFilter } from "@/lib/collection-insights";
import type { OwnProfile, SocialSummary } from "@moviemo/types";
import { RegionPicker } from "@/components/appearance/region-picker";
import { LanguagePicker } from "@/components/appearance/language-picker";
import { AnalyticsPreferences } from "@/components/analytics/analytics-preferences";
import { MovieCredits } from "@/components/layout/movie-credits";
import { PolicyLinks } from "@/components/policies/policy-links";
import { RequestBadge } from "@/components/social/request-badge";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { formatProfileLocation, navigateToHash, readLocationHash, subscribeToLocation } from "@/lib/group-navigation";
import { loginHref, workspaceAuthReturnPath } from "@/lib/supabase/auth-return-path";
import { MainNav } from "./main-nav";
import { workspaceViews as views, type View } from "./workspace-navigation";
import styles from "./workspace-shell.module.css";

const loadMemberHeader = () => import("./member-header-controls");
function PendingAccount() {
  const { t } = useI18n();
  return <LoadingIndicator compact label={t("계정 확인 중…")} />;
}
const AuthControls = dynamic(() => loadMemberHeader().then(module => module.AuthControls), {
  loading: PendingAccount,
});
const GlobalSearch = dynamic(() => loadMemberHeader().then(module => module.GlobalSearch), {
  loading: MovieSearchLink,
});

function MovieSearchLink() {
  const { t } = useI18n();
  // 비회원과 세션 확인 중에는 검색 링크만 표시하고 영화 목록은 이동할 때 받는다.
  return <Link className={styles.printNav} href="/films" prefetch={false} aria-label={t("영화 검색")}><Search size={19} /></Link>;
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
  onOpenCollectionRecords: (filter: RecordFilter) => void;
  stats?: { ratedMovies: number; reviews: number };
  onRequestStats?: () => void;
  onOpenMovie?: (movie: Movie) => void;
  profile?: OwnProfile;
  socialSummary: SocialSummary;
  accountLoading?: boolean;
  onGuestLogin?: (sameTab: boolean) => string | null | undefined;
}) {
  const { t } = useI18n();
  const { incomingRequests, incomingGroupInvitations } = socialSummary;
  const notificationCount = incomingRequests + incomingGroupInvitations;
  const locationHash = useSyncExternalStore(subscribeToLocation, readLocationHash, () => "");
  const guestLoginHref = loginHref(workspaceAuthReturnPath(locationHash, collectionView, diaryMonth));

  function openProfile(profileId: string) {
    navigateToHash(formatProfileLocation(profileId));
  }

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
          <a href="#discover" className={styles.logo} aria-label={t("무비모 홈")} onClick={event => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            navigate("discover");
          }}>
            <span className={styles.logoMark}><i /><i /><i /><i /></span>
            {t("무비모")}
          </a>
          <MainNav items={views} view={view ?? ""} navigate={navigate} extra={item => item.id === "friends" && notificationCount > 0 ? (
            <>
              <RequestBadge count={notificationCount} />
              {incomingRequests > 0 && <span className="sr-only">{t("받은 친구 요청 {count}개", { count: incomingRequests })}</span>}
              {incomingGroupInvitations > 0 && <span className="sr-only">{t("받은 그룹 초대 {count}개", { count: incomingGroupInvitations })}</span>}
            </>
          ) : null} />
          <div className={styles.headerActions}>
            <button className={`${styles.printNav} ${view === "print" ? styles.activePrintNav : ""}`} aria-label={t("프린트룸")} onClick={() => navigate("print")}>
              <Printer size={17} /><span>{t("프린트룸")}</span>
            </button>
            {user && onOpenMovie ? <GlobalSearch userId={user.id} onMovie={onOpenMovie} onUser={openProfile} /> : <MovieSearchLink />}
            {!user && accountLoading && <LoadingIndicator compact label={t("계정 확인 중…")} />}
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
                {t("로그인")}
              </Link>
            )}
          </div>
        </div>
      </header>
    </>
  );
}

export function GuestNotice({ pending = false }: { pending?: boolean }) {
  const { t } = useI18n();
  return (
    <p className={styles.guestNotice} data-pending={pending || undefined}>
      {t("로그인 없이 둘러보세요. 별점과 감상 기록은 로그인 후 남길 수 있어요.")}{" "}
      <Link href="/" prefetch={false}>{t("무비모 소개 ↗")}</Link>
    </p>
  );
}

export function WorkspaceFooter({ onDownloadBackup }: { onDownloadBackup?: () => void }) {
  const { t } = useI18n();
  return (
    <footer className={styles.footer}>
      <div>
        <strong>Moviemo</strong>
        <p>COLLECT SCENES.<span className={styles.sentenceGap} /> KEEP YOUR POINT OF VIEW.</p>
      </div>
      <div>
        <span>YOUR PERSONAL FILM ARCHIVE</span>
        <LanguagePicker />
        <RegionPicker />
        <PolicyLinks />
        <MovieCredits />
        <AnalyticsPreferences />
      </div>
      <button type="button" className={styles.textButton} onClick={onDownloadBackup} disabled={!onDownloadBackup}>
        {t("기록 백업 ↗")}
      </button>
    </footer>
  );
}

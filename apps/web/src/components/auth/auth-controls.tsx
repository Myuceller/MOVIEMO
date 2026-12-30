"use client";

import { SlidingGroup } from "@/components/ui/sliding-group";
import { useI18n } from "@moviemo/i18n/client";
import { useState, type CSSProperties } from "react";
import type { RecordFilter } from "@/lib/collection-insights";
import dynamic from "next/dynamic";
import { findAchievement } from "@/lib/achievements";
import { LoginForm } from "./login-screen";
import Link from "next/link";
import { LogOut, MessageSquareText, Settings, Star } from "lucide-react";
import type { User } from "@supabase/supabase-js";
import { getSupabaseClient } from "@/lib/supabase/client";
import { authMessage } from "@/lib/supabase/auth-errors";
import { Modal } from "@/components/moviemo/ui";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { AchievementsSkeleton } from "@/components/profile/achievement-preview";
import { UserAvatar } from "@/components/profile/user-avatar";
import type { OwnProfile } from "@moviemo/types";
import styles from "./auth.module.css";

const AchievementsPanel = dynamic(
  () => import("@/components/profile/achievements-panel").then(module => module.AchievementsPanel),
  { loading: () => <AchievementsSkeleton /> },
);

type ProfileStats = { ratedMovies: number; reviews: number };

function ProfileStatistics({ stats, onOpen }: { stats?: ProfileStats; onOpen: (filter: RecordFilter) => void }) {
  const { locale, t } = useI18n();
  const ratedMovies = stats?.ratedMovies.toLocaleString(locale) ?? "—";
  const reviews = stats?.reviews.toLocaleString(locale) ?? "—";
  const countWidth = Math.max(ratedMovies.length, reviews.length);

  return (
    <div className={styles.profileStats} style={{ "--count-characters": countWidth } as CSSProperties}>
      <button type="button" onClick={() => onOpen("all")}>
        <span className={styles.statLabel}><Star size={17} aria-hidden="true" />{t("평가한 영화")}</span>
        <span className={styles.statValue}>{ratedMovies}{locale === "ko" && <span lang="ko">편</span>}</span>
      </button>
      <button type="button" onClick={() => onOpen("reviews")}>
        <span className={styles.statLabel}><MessageSquareText size={17} aria-hidden="true" />{t("작성한 리뷰")}</span>
        <span className={styles.statValue}>{reviews}{locale === "ko" && <span lang="ko">개</span>}</span>
      </button>
    </div>
  );
}

export function AuthControls({ user, disabled = false, loading = false, stats, onRequestStats, onOpenCollectionRecords, profile }: {
  user: User | null;
  disabled?: boolean;
  loading?: boolean;
  stats?: ProfileStats;
  onRequestStats?: () => void;
  onOpenCollectionRecords: (filter: RecordFilter) => void;
  profile?: OwnProfile;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState<"login" | "profile" | null>(null);
  const [profileTab, setProfileTab] = useState<"profile" | "achievements">("profile");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const name = profile?.displayName || user?.user_metadata?.full_name || t("나의 계정");
  function openProfile() {
    if (!stats) onRequestStats?.();
    setError("");
    setProfileTab("profile");
    setOpen("profile");
  }
  function openCollectionRecords(filter: RecordFilter) {
    setOpen(null);
    onOpenCollectionRecords(filter);
  }
  async function logout() {
    setBusy(true); setError("");
    try { const { error } = await getSupabaseClient().auth.signOut({ scope: "local" }); if (error) throw error; setOpen(null); }
    catch (error) { setError(authMessage(error)); }
    finally { setBusy(false); }
  }
  return <>
    {loading ? <LoadingIndicator compact /> : user ? <button type="button" className={styles.profileTrigger} aria-label={t("내 프로필 열기")} aria-haspopup="dialog" aria-expanded={open === "profile"} onClick={openProfile}>
      <UserAvatar userId={user.id} name={name} imageUrl={profile?.avatarUrl} titleId={profile?.equippedTitle} key={profile?.equippedTitle} animate />
    </button> : <div className={styles.controls}><button onClick={() => setOpen("login")}>{t("로그인 / 가입")}</button></div>}
    {!loading && open === "profile" && user && <Modal title={t("내 프로필")} wide={profileTab === "achievements"} onClose={() => setOpen(null)}>
      <SlidingGroup className={styles.profileTabs} value={profileTab} label={t("내 프로필 메뉴")} onTabKeyDown={event => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const next = event.key === "Home" ? "profile" : event.key === "End" ? "achievements" : profileTab === "profile" ? "achievements" : "profile";
        setProfileTab(next);
        event.currentTarget.querySelectorAll<HTMLButtonElement>("[role=tab]")[next === "profile" ? 0 : 1]?.focus();
      }}>
        <button id="profile-overview-tab" role="tab" tabIndex={profileTab === "profile" ? 0 : -1} aria-selected={profileTab === "profile"} aria-controls="profile-overview-panel" onClick={() => setProfileTab("profile")}>{t("내 프로필")}</button>
        <button id="profile-achievements-tab" role="tab" tabIndex={profileTab === "achievements" ? 0 : -1} aria-selected={profileTab === "achievements"} aria-controls="profile-achievements-panel" onClick={() => setProfileTab("achievements")}>{t("도전과제")}</button>
      </SlidingGroup>
      <div id="profile-achievements-panel" role="tabpanel" aria-labelledby="profile-achievements-tab" hidden={profileTab !== "achievements"}>
        <AchievementsPanel key={user.id} userId={user.id} name={name} profile={profile} active={profileTab === "achievements"} />
      </div>
      {profileTab === "profile" && <div id="profile-overview-panel" role="tabpanel" aria-labelledby="profile-overview-tab">
      <div className={styles.profileSummary}>
        <UserAvatar userId={user.id} name={name} size="large" imageUrl={profile?.avatarUrl} titleId={profile?.equippedTitle} key={profile?.equippedTitle} animate />
        <strong className={styles.profileName}>{name}</strong>
        <span className={styles.profileTitle}>{t(findAchievement(profile?.equippedTitle).title)}</span>
      </div>
      <ProfileStatistics stats={stats} onOpen={openCollectionRecords} />
      {error && <p role="alert" className={styles.error}>{t(error)}</p>}
      <div className={styles.profileActions}>
        <Link href="/settings" className={styles.settingsButton} onClick={() => setOpen(null)}><Settings size={18} aria-hidden="true" />{t("설정")}</Link>
        <button type="button" className={styles.logoutButton} onClick={logout} disabled={disabled || busy}>
          {busy ? <LoadingIndicator size="small" label={t("로그아웃 중…")} /> : <><LogOut size={18} aria-hidden="true" />{t("로그아웃")}</>}
        </button>
      </div>
      </div>}
    </Modal>}
    {open === "login" && !user && <LoginDialog onClose={() => setOpen(null)} />}
  </>;
}

function LoginDialog({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  return <Modal title={t("무비모 로그인")} historyKey="moviemoLogin" onClose={onClose}><LoginForm onSuccess={onClose} /></Modal>;
}

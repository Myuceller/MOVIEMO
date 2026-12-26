"use client";

import { SafetyHistory } from "./safety-history";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { ChevronRight, KeyRound, LogOut } from "lucide-react";
import { BackIcon } from "@/components/ui/back-icon";
import { AnalyticsPreferences } from "@/components/analytics/analytics-preferences";
import { AppearancePicker } from "@/components/appearance/appearance-picker";
import { PolicyLinks } from "@/components/policies/policy-links";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { getSupabaseClient } from "@/lib/supabase/client";
import { authMessage } from "@/lib/supabase/auth-errors";
import { SocialSettings } from "./social-settings";
import { useOwnProfile } from "@/hooks/use-own-profile";
import styles from "./account-settings.module.css";

export function AccountSettings({ user }: { user: User }) {
  const router = useRouter();
  const own = useOwnProfile(user.id);
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [isSigningOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");

  async function signOut() {
    if (isSigningOut) return;
    setSigningOut(true);
    setSignOutError("");
    try {
      const { error } = await getSupabaseClient().auth.signOut({ scope: "local" });
      if (error) throw error;
      router.replace("/app");
    } catch (error) {
      setSignOutError(authMessage(error));
      setSigningOut(false);
    }
  }

  async function resetPassword() {
    if (!user?.email || pending.current) return;
    pending.current = true;
    setBusy(true); setError("");
    try {
      const { error } = await getSupabaseClient().auth.resetPasswordForEmail(user.email, {
        redirectTo: `${window.location.origin}/auth/reset-password`,
      });
      if (error) throw error;
      setSent(true);
    } catch (error) { setError(authMessage(error)); }
    finally { pending.current = false; setBusy(false); }
  }

  const emailLogin = user.identities?.some(identity => identity.provider === "email");

  return <main id="main" className={styles.page}>
    <Link href="/app" className={styles.back}><BackIcon />무비모</Link>
    <header className={styles.heading}>
      <span>YOUR ACCOUNT</span>
      <h1>계정 설정</h1>
      <p>프로필과 공개 범위를 관리하세요.</p>
    </header>
    <div className={styles.layout}>
    <section className={styles.card} aria-labelledby="account-heading">
      <div className={styles.cardHeading}>
        <h2 id="account-heading">프로필 설정</h2>
        <p>친구들에게 보여질 내 정보를 설정해요.</p>
      </div>
      <SocialSettings key={user.id} profile={own.profile} error={own.error} loading={own.loading} onRetry={own.reload}>
        <dl className={styles.details}><div><dt>이메일</dt><dd>{user.email || "연결된 이메일 없음"}</dd></div></dl>
      </SocialSettings>
    </section>
    <div className={styles.accountActions}>
    <section className={styles.card} aria-labelledby="appearance-heading">
      <div className={styles.cardHeading}>
        <h2 id="appearance-heading">화면 설정</h2>
        <p>이 기기에서 사용할 화면 모드를 선택하세요.</p>
      </div>
      <AppearancePicker />
    </section>
    <section className={styles.card} aria-labelledby="safety-heading">
      <h2 id="safety-heading">신고 및 차단</h2>
      <SafetyHistory key={user.id} viewerId={user.id} />
    </section>
    <AnalyticsPreferences variant="settings" />
    {emailLogin && <section className={styles.card} aria-labelledby="security-heading">
      <h2 id="security-heading">보안</h2>
      <div className={styles.security}><div><strong>비밀번호</strong><p>가입한 이메일로 재설정 링크를 받아요.</p></div>
        <button type="button" disabled={busy || sent || !user.email} onClick={resetPassword}>
          {busy ? <LoadingIndicator size="small" label="전송 중…" /> : <><KeyRound size={17} aria-hidden="true" />{sent ? "메일 전송 완료" : "비밀번호 재설정"}</>}
        </button>
      </div>
      {sent && <p role="status" className={styles.success}>메일을 확인해 주세요. 링크는 이 브라우저에서 열어 주세요.</p>}
      {error && <p role="alert" className={styles.error}>{error}</p>}
    </section>}
    <section className={styles.card} aria-labelledby="session-heading">
      <h2 id="session-heading">계정 관리</h2>
      <div className={styles.session}>
        <div><strong>로그아웃</strong><p>이 기기에서 로그아웃해요.</p></div>
        <button type="button" disabled={isSigningOut} onClick={() => void signOut()}>
          {isSigningOut ? <LoadingIndicator size="small" label="로그아웃 중…" /> : <><LogOut size={17} aria-hidden="true" />로그아웃</>}
        </button>
      </div>
      {signOutError && <p role="alert" className={styles.error}>{signOutError}</p>}
      <Link href="/account/delete" prefetch={false} className={styles.withdrawal}>
        회원 탈퇴 <ChevronRight size={16} aria-hidden="true" />
      </Link>
    </section>
    </div>
    </div>
    <PolicyLinks />
  </main>;
}

"use client";

import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { ChevronDown, ChevronRight, KeyRound, LogOut, UserRoundMinus } from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { authMessage } from "@/lib/supabase/auth-errors";
import { getResendSeconds } from "@/lib/supabase/signup-code";
import styles from "./account-settings.module.css";

const resetResendDelayMs = 60_000;

function PasswordReset({ email }: { email: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [isSending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [resendAt, setResendAt] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const pending = useRef(false);

  useEffect(() => {
    if (!resendAt) return;
    const timer = window.setInterval(() => {
      const remaining = getResendSeconds(resendAt, Date.now());
      setSecondsLeft(remaining);
      if (!remaining) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendAt]);

  async function sendResetEmail() {
    if (pending.current || Date.now() < resendAt) return;
    pending.current = true;
    setSending(true);
    setError("");
    try {
      const { error } = await getSupabaseClient().auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/auth/reset-password`,
      });
      if (error) throw error;
      setSecondsLeft(resetResendDelayMs / 1000);
      setResendAt(Date.now() + resetResendDelayMs);
    } catch (error) {
      setError(authMessage(error));
    } finally {
      pending.current = false;
      setSending(false);
    }
  }

  const sendLabel = resendAt ? t("다시 보내기") : t("재설정 메일 보내기");

  return (
    <div>
      <button className={styles.row} type="button" onClick={() => setOpen(!open)}
        aria-expanded={open} aria-controls="password-reset">
        <KeyRound aria-hidden="true" />{t("비밀번호 재설정")}<ChevronDown aria-hidden="true" />
      </button>
      <div id="password-reset" className={styles.expanded} hidden={!open}>
        <p>{t("{email} 주소로 비밀번호 재설정 링크를 보내요.", { email })}</p>
        <button type="button" className={styles.secondary} onClick={sendResetEmail}
          disabled={isSending || secondsLeft > 0}>
          {isSending ? t("전송 중…") : sendLabel}
          {secondsLeft > 0 && t(" ({secondsLeft}초)", { secondsLeft })}
        </button>
        {error && <p className={styles.error} role="alert">{t(error)}</p>}
        {!!resendAt && !isSending && !error && (
          <p role="status">{t("메일을 보냈어요. 이 브라우저에서 링크를 열어 주세요.")}</p>
        )}
      </div>
    </div>
  );
}

export function AccountActions({ user }: { user: User }) {
  const { t } = useI18n();
  const router = useRouter();
  const [isSigningOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const hasEmailLogin = user.identities?.some(identity => identity.provider === "email")
    || user.app_metadata?.providers?.includes("email") || user.app_metadata?.provider === "email";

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

  return (
    <>
      {hasEmailLogin && user.email && <PasswordReset key={user.email} email={user.email} />}
      <div>
        <button className={styles.row} type="button" disabled={isSigningOut} onClick={signOut}>
          <LogOut aria-hidden="true" />{isSigningOut ? t("로그아웃 중…") : t("로그아웃")}
          <ChevronRight aria-hidden="true" />
        </button>
        {signOutError && <p role="alert" className={styles.error}>{t(signOutError)}</p>}
      </div>
      <Link href="/account/delete" prefetch={false} className={`${styles.row} ${styles.withdrawal}`}>
        <UserRoundMinus aria-hidden="true" />{t("회원 탈퇴")}<ChevronRight aria-hidden="true" />
      </Link>
    </>
  );
}

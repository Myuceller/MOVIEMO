"use client";

import { useI18n } from "@moviemo/i18n/client";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { finishLoginCallback } from "@/lib/login-action";
import { getSupabaseClient } from "@/lib/supabase/client";
import { authMessage } from "@/lib/supabase/auth-errors";
import { completeAuthReturn } from "@/lib/supabase/complete-auth-return";
import { HomeLogo } from "@/components/layout/home-logo";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { SignupCompletion } from "./signup-completion";
import styles from "./auth.module.css";

export function AuthReturn({ resetPassword = false }: { resetPassword?: boolean }) {
  const { t } = useI18n();
  const [appHref, setAppHref] = useState("");
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [retryHref, setRetryHref] = useState("/login");
  const callbackResult = useRef<ReturnType<typeof completeAuthReturn> | null>(null);
  const [signup, setSignup] = useState<Extract<Awaited<ReturnType<typeof completeAuthReturn>>, { status: "signup" }>>();

  useEffect(() => {
    let active = true;
    const callbackUrl = new URL(window.location.href);
    const requestId = new URLSearchParams(callbackUrl.hash.slice(1)).get("resume");
    // Reuse the in-flight exchange if React re-runs the effect.
    callbackResult.current ??= completeAuthReturn(
      callbackUrl,
      resetPassword,
      async code => {
        const result = await getSupabaseClient().auth.exchangeCodeForSession(code);
        if (!resetPassword && !result.error) {
          finishLoginCallback(requestId, result.data.session?.user.id);
        }
        return result;
      },
    );
    void callbackResult.current.then((result) => {
      if (!active) return;
      window.history.replaceState(window.history.state, "", window.location.pathname);
      if (result.status === "return-to-app") {
        setAppHref(result.href);
        try {
          window.location.replace(result.href);
        } catch {
          // 자동 이동을 지원하지 않는 브라우저에는 직접 열기 링크를 남긴다.
        }
      } else if (result.status === "signed-in") {
        window.location.replace(result.destination);
      } else if (result.status === "signup") {
        setSignup(result);
      } else if (result.status === "reset-ready") {
        setReady(true);
      } else {
        if (!resetPassword) finishLoginCallback(requestId);
        setError(result.message);
        setRetryHref(result.retryHref);
      }
    });
    return () => { active = false; };
  }, [resetPassword]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const { error } = await getSupabaseClient().auth.updateUser({ password });
      if (error) throw error;
      setPassword(""); setDone(true);
    } catch (error) { setError(authMessage(error)); }
    finally { setBusy(false); }
  }

  if (appHref) {
    return (
      <main id="main" tabIndex={-1} className={styles.returnPage}>
        <HomeLogo />
        <h1>{t("무비모 앱으로 돌아가기")}</h1>
        <p>{t("앱이 자동으로 열리지 않으면 아래 링크를 눌러 주세요.")}</p>
        <a className={styles.returnAction} href={appHref} rel="noreferrer">{t("무비모 앱 열기")}</a>
      </main>
    );
  }

  if (signup) return <SignupCompletion {...signup} />;

  return (
    <main id="main" tabIndex={-1} className={styles.returnPage}>
      <HomeLogo />
      <h1>{resetPassword ? t("비밀번호 재설정") : t("로그인 확인")}</h1>
      {error && <p role="alert" className={styles.error}>{t(error)}</p>}
      {done && (
        <>
          <p role="status">{t("비밀번호를 변경했습니다.")}</p>
          <Link className={styles.returnAction} href="/app" prefetch={false} replace>
            {t("무비모로 돌아가기")}
          </Link>
        </>
      )}
      {ready && !done && (
        <form className={styles.form} onSubmit={submit}>
          <label>
            {t("새 비밀번호")}
            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              maxLength={128}
              value={password}
              onChange={event => setPassword(event.target.value)}
              disabled={busy}
            />
          </label>
          <button className={styles.primary} disabled={busy}>
            {busy ? <LoadingIndicator size="small" label={t("변경 중…")} /> : t("비밀번호 변경")}
          </button>
        </form>
      )}
      {!ready && !error && <LoadingIndicator label={t("로그인 중…")} />}
      {!ready && error && (
        <Link className={styles.returnAction} href={retryHref}>{t("로그인 화면으로 돌아가기")}</Link>
      )}
    </main>
  );
}

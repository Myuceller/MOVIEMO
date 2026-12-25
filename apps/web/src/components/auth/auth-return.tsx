"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { authMessage } from "@/lib/supabase/auth-errors";
import { completeAuthReturn } from "@/lib/supabase/complete-auth-return";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { SignupCompletion } from "./signup-completion";
import styles from "./auth.module.css";

export function AuthReturn({ resetPassword = false }: { resetPassword?: boolean }) {
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [retryHref, setRetryHref] = useState("/login");
  const [appHref, setAppHref] = useState("");
  const callbackResult = useRef<ReturnType<typeof completeAuthReturn> | null>(null);
  const [signup, setSignup] = useState<Extract<Awaited<ReturnType<typeof completeAuthReturn>>, { status: "signup" }>>();

  useEffect(() => {
    let active = true;
    // Reuse the in-flight exchange if React re-runs the effect.
    callbackResult.current ??= completeAuthReturn(
      new URL(window.location.href),
      resetPassword,
      (code) => getSupabaseClient().auth.exchangeCodeForSession(code),
    );
    void callbackResult.current.then((result) => {
      if (!active) return;
      window.history.replaceState(window.history.state, "", window.location.pathname);
      if (result.status === "return-to-app") {
        setAppHref(result.href);
        try {
          window.location.replace(result.href);
        } catch {
          // 자동으로 앱을 열 수 없는 브라우저에서는 아래 링크를 사용한다.
        }
      } else if (result.status === "signed-in") {
        window.location.replace(result.destination);
      } else if (result.status === "signup") {
        setSignup(result);
      } else if (result.status === "reset-ready") {
        setReady(true);
      } else {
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
    return <main id="main" tabIndex={-1} className={styles.form} style={{ maxWidth: 440, margin: "80px auto", padding: 24 }}>
      <h1>무비모 앱으로 돌아가기</h1>
      <p>앱이 자동으로 열리지 않으면 아래 버튼을 눌러 주세요.</p>
      <a
        href={appHref}
        rel="noreferrer"
        className={styles.primary}
        style={{ display: "grid", placeItems: "center", borderRadius: 14 }}
      >
        무비모 앱 열기
      </a>
    </main>;
  }
  if (signup) return <SignupCompletion {...signup} />;

  return <main id="main" tabIndex={-1} style={{ maxWidth: 440, margin: "80px auto", padding: 24 }}>
    <h1>{resetPassword ? "비밀번호 재설정" : "로그인 확인"}</h1>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {done ? <p role="status">비밀번호를 변경했습니다.</p> : ready ? <form className={styles.form} onSubmit={submit}>
      <label>새 비밀번호<input type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} disabled={busy} /></label>
      <button className={styles.primary} disabled={busy}>{busy ? <LoadingIndicator size="small" label="변경 중…" /> : "비밀번호 변경"}</button>
    </form> : !error && <LoadingIndicator label="로그인 중…" />}
    <p><Link href={error && !ready ? retryHref : "/"}>{error && !ready ? "로그인 화면으로 돌아가기" : "무비모로 돌아가기"}</Link></p>
  </main>;
}

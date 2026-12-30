"use client";

import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { cancelLoginRequest } from "@/lib/login-action";
import { HomeLogo } from "@/components/layout/home-logo";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { isCurrentSignupConsent, needsSignupConsent, type SignupConsent } from "@/lib/signup-policy";
import { getSupabaseClient } from "@/lib/supabase/client";
import { emptySignupConsent, SignupAgreements } from "./signup-agreements";
import styles from "./signup-agreements.module.css";
import authStyles from "./auth.module.css";

interface SignupCompletionProps {
  session: Session;
  consent?: SignupConsent;
  destination?: string;
}

async function saveConsent(session: Session, consent: SignupConsent) {
  const { auth } = getSupabaseClient();
  const current = await auth.getSession();
  if (current.data.session?.user.id !== session.user.id) return false;
  const response = await fetch("/api/auth/signup-consent", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${current.data.session.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(consent),
  });
  if (!response.ok) return false;
  // 새 app_metadata가 반영된 세션을 받은 뒤에만 회원 화면으로 전환한다.
  const { data, error } = await auth.refreshSession();
  return !error && data.user?.id === session.user.id && !needsSignupConsent(data.user);
}

export function SignupCompletion({ session, consent, destination }: SignupCompletionProps) {
  const { t } = useI18n();
  const [agreements, setAgreements] = useState(consent ?? emptySignupConsent);
  const [saving, setSaving] = useState(!!consent);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const pending = useRef(false);
  const attemptedAutomaticSave = useRef(false);

  const finishSignup = useCallback(async (accepted: SignupConsent) => {
    if (pending.current || !isCurrentSignupConsent(accepted)) return;
    pending.current = true;
    setSaving(true);
    setError("");
    const saved = await saveConsent(session, accepted).catch(() => false);
    if (saved) {
      if (destination) window.location.replace(destination);
      return;
    }
    pending.current = false;
    setSaving(false);
    setError(defineMessage("가입 확인을 마치지 못했어요. 다시 시도하거나 로그아웃 후 로그인해 주세요."));
  }, [session, destination]);

  useEffect(() => {
    if (!consent || attemptedAutomaticSave.current) return;
    attemptedAutomaticSave.current = true;
    // 로그인 이벤트의 인증 잠금이 해제된 다음 세션을 갱신한다.
    void Promise.resolve().then(() => finishSignup(consent));
  }, [consent, finishSignup]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    if (!isCurrentSignupConsent(agreements)) {
      event.currentTarget.querySelector<HTMLInputElement>('input[type="checkbox"]:not(:checked)')?.focus();
      return;
    }
    void finishSignup(agreements);
  }

  async function cancel() {
    cancelLoginRequest();
    const { error } = await getSupabaseClient().auth.signOut({ scope: "local" });
    if (error) setError(defineMessage("로그아웃하지 못했어요. 다시 시도해 주세요."));
    else window.location.replace("/");
  }

  return (
    <main id="main" className={styles.completion}>
      <HomeLogo />
      {saving ? <LoadingIndicator label={t("가입 동의를 저장하고 있어요…")} /> : (
        <>
          <h1>{t("무비모 가입 마무리")}</h1>
          <p>{t("인증이 끝났어요. 가입하려면 아래 내용을 확인해 주세요. 동의하지 않으면 로그아웃할 수 있어요.")}</p>
          <form className={authStyles.form} onSubmit={submit} noValidate>
            <SignupAgreements
              value={agreements}
              onChange={setAgreements}
              disabled={saving}
              showError={submitted && !isCurrentSignupConsent(agreements)}
            />
            {error && <p role="alert" className={authStyles.error}>{t(error)}</p>}
            <button type="submit" className={authStyles.primary}>{t("동의하고 가입 완료")}</button>
            <button type="button" onClick={cancel}>{t("로그아웃하고 나가기")}</button>
          </form>
          <Link href="/account/delete" prefetch={false} className={styles.deleteAccount}>
            {t("가입을 마치지 않고 계정 삭제하기")}
          </Link>
        </>
      )}
    </main>
  );
}

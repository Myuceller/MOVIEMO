"use client";

import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useId, useRef, useState, type ClipboardEvent } from "react";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { authMessage } from "@/lib/supabase/auth-errors";
import type { AuthMode } from "@/lib/supabase/auth-form";
import { authCallbackUrl } from "@/lib/supabase/auth-return-path";
import { getSupabaseClient } from "@/lib/supabase/client";
import type { SignupConsent } from "@/lib/signup-policy";
import { withEmailSignupConsent } from "@/lib/supabase/signup-intent";
import {
  getResendSeconds,
  normalizeSignupCode,
  signupCodeLength,
  verifySignupCode,
} from "@/lib/supabase/signup-code";
import { AuthPosterImage } from "./auth-poster-image";
import { confirmationPosters } from "./auth-posters";
import styles from "./signup-confirmation.module.css";

type SignupConfirmationProps = {
  email: string;
  mode: AuthMode;
  consent?: SignupConsent;
  resendAvailableAtMs: number;
  onStartCooldown: () => void;
  onReturnToForm: (mode: AuthMode) => void;
  onVerified?: () => void;
};

const digitPositions = Array.from({ length: signupCodeLength }, (_, index) => index);

function ResendButton({ availableAtMs, busy, onResend }: {
  availableAtMs: number;
  busy: boolean;
  onResend: () => void;
}) {
  const { t } = useI18n();
  const [secondsLeft, setSecondsLeft] = useState(() => getResendSeconds(availableAtMs, Date.now()));

  const isCoolingDown = secondsLeft > 0;

  useEffect(() => {
    if (!isCoolingDown) return;
    // 백그라운드에 있다가 돌아와도 실제 경과한 시간을 반영한다.
    const timer = window.setInterval(() => {
      setSecondsLeft(getResendSeconds(availableAtMs, Date.now()));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [availableAtMs, isCoolingDown]);

  return (
    <button type="button" onClick={onResend} disabled={busy || isCoolingDown}>
      {t("다시 보내기")}{isCoolingDown && <span>{t(" ({secondsLeft}초)", { secondsLeft })}</span>}
    </button>
  );
}

export function SignupConfirmation({
  email, mode, consent, resendAvailableAtMs, onStartCooldown, onReturnToForm, onVerified,
}: SignupConfirmationProps) {
  const { t } = useI18n();
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const requestPending = useRef(false);
  const [action, setAction] = useState<"verifying" | "resending" | "verified" | null>(null);
  const [code, setCode] = useState("");
  const [cursor, setCursor] = useState(0);
  const [codeError, setCodeError] = useState("");
  const [resendError, setResendError] = useState("");
  const [resent, setResent] = useState(false);
  const busy = action !== null;

  useEffect(() => {
    if (!busy && !resendError) inputRef.current?.focus();
  }, [busy, resendError]);

  async function verify(codeToVerify: string) {
    if (requestPending.current) return;
    requestPending.current = true;
    setAction("verifying");
    try {
      const result = await withEmailSignupConsent(email, consent, () =>
        verifySignupCode(getSupabaseClient().auth, email, codeToVerify),
      );
      if (result.verified) {
        setAction("verified");
        onVerified?.();
        return;
      }
      setCodeError(result.message);
    } catch (error) {
      setCodeError(authMessage(error));
    }
    requestPending.current = false;
    setAction(null);
    setCode("");
    setCursor(0);
  }

  function updateCode(value: string) {
    if (requestPending.current) return;
    setResendError("");
    const digits = normalizeSignupCode(value);
    if (digits.length > signupCodeLength || /\D/.test(digits)) {
      setCodeError(t("숫자 6자리만 입력해 주세요."));
      return;
    }
    setCodeError("");
    setCode(digits);
    setCursor(digits.length);
    if (digits.length === signupCodeLength) void verify(digits);
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
    const digits = normalizeSignupCode(event.clipboardData.getData("text"));
    // 일부를 입력한 뒤 번호 전체를 붙여넣으면 기존 입력을 대체한다.
    if (digits.length < signupCodeLength) return;
    event.preventDefault();
    updateCode(digits);
  }

  async function resend() {
    if (requestPending.current || Date.now() < resendAvailableAtMs) return;
    requestPending.current = true;
    setAction("resending");
    setCodeError("");
    setResendError("");
    setResent(false);
    try {
      const { error } = await getSupabaseClient().auth.resend({
        type: "signup",
        email,
        options: { emailRedirectTo: authCallbackUrl(new URL(window.location.href)) },
      });
      if (error) {
        if (error.code === "over_email_send_rate_limit" || error.code === "over_request_rate_limit") {
          onStartCooldown();
        }
        setResendError(authMessage(error));
        return;
      }
      onStartCooldown();
      setCode("");
      setCursor(0);
      setResent(true);
    } catch (error) {
      setResendError(authMessage(error));
    } finally {
      requestPending.current = false;
      setAction(null);
    }
  }

  return (
    <section className={styles.confirmation} aria-labelledby={id + "-heading"}>
      <div className={styles.posters} aria-hidden="true">
        {confirmationPosters.map(poster => (
          <AuthPosterImage
            key={poster.movieId}
            poster={poster}
            width={80}
            height={120}
            sizes="80px"
          />
        ))}
      </div>
      <h1 id={id + "-heading"}>{t("인증번호를 입력해 주세요")}</h1>
      <div className={styles.recipient}>
        <strong>{email}</strong>
        <button
          type="button"
          aria-label={t("이메일 주소 수정")}
          disabled={busy}
          onClick={() => onReturnToForm(mode)}
        >
          {t("수정")}
        </button>
      </div>
      <p className={styles.description} id={id + "-hint"}>
        {t("가장 최근 메일의 숫자 {count}자리를 입력하면 바로 로그인돼요.", { count: signupCodeLength })}
      </p>
      <label className={styles.boxes}>
        <input
          ref={inputRef}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          spellCheck={false}
          aria-label={t("이메일 인증번호 {signupCodeLength}자리", { signupCodeLength })}
          aria-describedby={id + "-hint " + id + "-status"}
          aria-invalid={!!codeError}
          value={code}
          readOnly={busy}
          onChange={event => updateCode(event.currentTarget.value)}
          onClick={event => event.currentTarget.setSelectionRange(code.length, code.length)}
          onSelect={event => setCursor(event.currentTarget.selectionStart ?? code.length)}
          onPaste={handlePaste}
        />
        {digitPositions.map(position => (
          <span
            key={position}
            aria-hidden="true"
            data-current={position === cursor && !busy}
          >
            {code[position]}
          </span>
        ))}
      </label>
      <div id={id + "-status"} className={styles.status} role="status">
        {action === "verifying" && <LoadingIndicator size="small" label={t("인증번호 확인 중…")} />}
        {action === "verified" && t("인증이 완료됐어요.")}
        {action === "resending" && <LoadingIndicator size="small" label={t("인증번호 전송 중…")} />}
        {codeError && <span className={styles.error}>{t(codeError)}</span>}
        {resendError && <span className={styles.error}>{t(resendError)}</span>}
        {resent && !busy && !codeError && t("새로 받은 메일의 번호를 입력해 주세요.")}
      </div>
      <div className={styles.resend}>
        {t("메일이 안 왔나요?")}
        <ResendButton
          key={resendAvailableAtMs}
          availableAtMs={resendAvailableAtMs}
          busy={busy}
          onResend={resend}
        />
      </div>
      <p className={styles.hint}>
        {mode === "login" && !resent
          ? t("인증번호가 없으면 다시 보내기를 눌러 주세요.")
          : t("스팸함도 확인해 보세요.")}
      </p>
      <button
        type="button"
        className={styles.login}
        disabled={busy}
        onClick={() => onReturnToForm("login")}
      >
        {t("로그인으로 돌아가기")}
      </button>
    </section>
  );
}

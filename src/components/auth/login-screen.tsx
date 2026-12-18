"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { Eye, EyeOff, MailCheck } from "lucide-react";
import { validateAuthForm, validateEmail, type AuthField, type AuthMode } from "@/lib/supabase/auth-form";
import { getSupabaseClient } from "@/lib/supabase/client";
import { authMessage } from "@/lib/supabase/auth-errors";
import { authCallbackUrl } from "@/lib/supabase/auth-return-path";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import styles from "./auth.module.css";

type SocialProvider = "google" | "kakao";
type AuthAction = SocialProvider | "email" | "password-reset" | "confirmation-resend";
type AuthFormError = { action: AuthAction; message: string };

const socialSignInOptions = [
  {
    provider: "google",
    enabled: process.env.NEXT_PUBLIC_SUPABASE_GOOGLE_ENABLED === "true",
    label: "Google 로그인",
    pendingLabel: "Google에 연결 중…",
    mark: "/images/google-sign-in-mark.png",
  },
  {
    provider: "kakao",
    enabled: process.env.NEXT_PUBLIC_SUPABASE_KAKAO_ENABLED === "true",
    label: "카카오 로그인",
    pendingLabel: "카카오에 연결 중…",
    mark: "/images/kakao-login-mark.png",
  },
] as const;

const enabledSocialOptions = socialSignInOptions.filter(option => option.enabled);
/** 로그인 화면 위쪽에 깔리는 포스터 벽. 열마다 순서를 달리해 같은 줄이 나란히 보이지 않게 한다. */
const collagePosters = [
  ["past-lives", "whiplash", "perfect-days", "grand-budapest", "interstellar"],
  ["grand-budapest", "interstellar", "lalaland-backdrop", "past-lives", "whiplash"],
  ["interstellar", "perfect-days", "whiplash", "lalaland-backdrop", "past-lives"],
  ["perfect-days", "lalaland-backdrop", "grand-budapest", "whiplash", "interstellar"],
];
const kakaoProfileScope = "profile_nickname,profile_image";
const confirmationResendDelayMs = 60_000;

export function LoginScreen({ error, checkingSession = false }: {
  error: string | null;
  checkingSession?: boolean;
}) {
  if (checkingSession) {
    return (
      <main id="main" className={styles.sessionLoading}>
        <LoadingIndicator label="계정을 확인하는 중…" />
      </main>
    );
  }

  return (
    <main id="main" className={styles.page}>
      <div className={styles.collage} aria-hidden="true">
        {collagePosters.map((column, columnIndex) => (
          <div className={styles.collageColumn} key={columnIndex}>
            {column.map(poster => <Image key={poster} src={`/images/${poster}.jpg`} width={160} height={240} sizes="160px" alt="" />)}
          </div>
        ))}
      </div>
      <Link href="/" prefetch={false} className={styles.brand} aria-label="SceneLog 홈">
        <span className={styles.mark} aria-hidden="true"><i /><i /><i /><i /></span>SceneLog
      </Link>
      <section className={styles.panel} aria-label="로그인">
        <div className={styles.panelInner}>
          {error && <p role="alert" className={styles.error}>{error}</p>}
          <LoginForm />
        </div>
      </section>
    </main>
  );
}

export function LoginForm({ onSuccess }: { onSuccess?: () => void }) {
  const [mode, setMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [nickname, setNickname] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [touched, setTouched] = useState<Partial<Record<AuthField, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [activeAction, setActiveAction] = useState<AuthAction | null>(null);
  const pendingAction = useRef<AuthAction | null>(null);
  const [error, setError] = useState<AuthFormError | null>(null);
  const [notice, setNotice] = useState("");
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null);
  const [confirmationResendCooldown, setConfirmationResendCooldown] =
    useState<{ email: string } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const confirmationHeadingRef = useRef<HTMLHeadingElement>(null);
  const shouldFocusEmail = useRef(false);
  const id = useId();
  const signup = mode === "signup";
  const busy = activeAction !== null;
  const socialError = error?.action === "google" || error?.action === "kakao";
  const errors = validateAuthForm(mode, { email, nickname, password, passwordConfirm });
  const isConfirmationResendCoolingDown =
    confirmationResendCooldown !== null &&
    confirmationResendCooldown.email === confirmationEmail?.toLowerCase();

  useEffect(() => {
    function restoreSocialButtons(event: PageTransitionEvent) {
      const action = pendingAction.current;
      if (event.persisted && (action === "google" || action === "kakao")) {
        pendingAction.current = null;
        setActiveAction(null);
      }
    }

    window.addEventListener("pageshow", restoreSocialButtons);
    return () => window.removeEventListener("pageshow", restoreSocialButtons);
  }, []);

  useEffect(() => {
    if (!confirmationResendCooldown) return;
    const timeoutId = window.setTimeout(() => {
      setConfirmationResendCooldown(null);
    }, confirmationResendDelayMs);
    return () => window.clearTimeout(timeoutId);
  }, [confirmationResendCooldown]);

  useEffect(() => {
    if (confirmationEmail) {
      confirmationHeadingRef.current?.focus();
    } else if (shouldFocusEmail.current) {
      shouldFocusEmail.current = false;
      formRef.current?.querySelector<HTMLInputElement>('input[name="email"]')?.focus();
    }
  }, [confirmationEmail]);

  function beginAction(action: AuthAction) {
    pendingAction.current = action;
    setActiveAction(action);
    setError(null);
    setNotice("");
  }

  function finishAction() {
    pendingAction.current = null;
    setActiveAction(null);
  }

  function fieldError(field: AuthField) {
    return submitted || touched[field] || (field === "passwordConfirm" && passwordConfirm.length > 0) ? errors[field] : undefined;
  }
  function touch(field: AuthField) { setTouched(current => ({ ...current, [field]: true })); }

  function clearPasswordFields() {
    setPassword("");
    setPasswordConfirm("");
    setTouched({});
    setSubmitted(false);
  }

  function changeMode(next: AuthMode) {
    setMode(next);
    clearPasswordFields();
    setError(null);
    setNotice("");
    setConfirmationEmail(null);
  }

  function returnToEmailForm(next: AuthMode) {
    shouldFocusEmail.current = true;
    changeMode(next);
  }

  function startConfirmationResendCooldown(emailAddress: string) {
    setConfirmationResendCooldown({ email: emailAddress.toLowerCase() });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingAction.current) return;
    setSubmitted(true);
    const firstInvalid = (["nickname", "email", "password", "passwordConfirm"] as const).find(field => errors[field]);
    if (firstInvalid) {
      setError(null);
      setNotice("");
      (formRef.current?.elements.namedItem(firstInvalid) as HTMLInputElement | null)?.focus();
      return;
    }
    beginAction("email");
    try {
      const auth = getSupabaseClient().auth;
      const emailAddress = email.trim();
      const { data, error } = signup
        ? await auth.signUp({
          email: emailAddress,
          password,
          options: {
            emailRedirectTo: authCallbackUrl(new URL(window.location.href)),
            data: { display_name: nickname.trim() },
          },
        })
        : await auth.signInWithPassword({ email: emailAddress, password });
      if (!signup && error?.code === "email_not_confirmed") {
        clearPasswordFields();
        setConfirmationEmail(emailAddress);
        return;
      }
      if (error) throw error;
      clearPasswordFields();
      if (data.session) {
        onSuccess?.();
      } else {
        startConfirmationResendCooldown(emailAddress);
        setConfirmationEmail(emailAddress);
      }
    } catch (error) {
      setError({ action: "email", message: authMessage(error) });
    } finally {
      finishAction();
    }
  }

  async function resendConfirmationEmail() {
    if (!confirmationEmail || pendingAction.current || isConfirmationResendCoolingDown) return;
    beginAction("confirmation-resend");

    try {
      const { error } = await getSupabaseClient().auth.resend({
        type: "signup",
        email: confirmationEmail,
        options: { emailRedirectTo: authCallbackUrl(new URL(window.location.href)) },
      });
      if (error?.code === "over_email_send_rate_limit" || error?.code === "over_request_rate_limit") {
        startConfirmationResendCooldown(confirmationEmail);
      }
      if (error) throw error;

      startConfirmationResendCooldown(confirmationEmail);
      setNotice("가입 확인이 필요한 주소라면 새 메일이 도착합니다.");
    } catch (error) {
      setError({ action: "confirmation-resend", message: authMessage(error) });
    } finally {
      finishAction();
    }
  }

  async function startSocialSignIn(provider: SocialProvider) {
    if (pendingAction.current) return;
    beginAction(provider);

    try {
      const { data, error } = await getSupabaseClient().auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: authCallbackUrl(new URL(window.location.href)),
          // Supabase의 기본 카카오 범위에는 비즈 앱에서만 사용할 수 있는 이메일이 포함된다.
          queryParams: provider === "kakao" ? { scope: kakaoProfileScope } : undefined,
          skipBrowserRedirect: true,
        },
      });
      if (error) throw error;
      if (!data.url) throw new Error("OAuth redirect URL was missing");
      window.location.assign(data.url);
    } catch (error) {
      setError({ action: provider, message: authMessage(error) });
      finishAction();
    }
  }

  async function resetPassword() {
    if (pendingAction.current) return;
    touch("email");
    if (validateEmail(email)) { (formRef.current?.elements.namedItem("email") as HTMLInputElement | null)?.focus(); return; }
    beginAction("password-reset");
    try {
      const { error } = await getSupabaseClient().auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/auth/reset-password` });
      if (error) throw error;
      setNotice("가입된 이메일이라면 비밀번호 재설정 안내가 도착합니다.");
    } catch (error) {
      setError({ action: "password-reset", message: authMessage(error) });
    } finally {
      finishAction();
    }
  }
  if (confirmationEmail) {
    return (
      <div className={styles.confirmation}>
        <MailCheck size={32} aria-hidden="true" />
        <h1 ref={confirmationHeadingRef} tabIndex={-1} className={styles.title}>이메일을 확인해 주세요</h1>
        <p className={styles.description}>
          <strong>{confirmationEmail}</strong>의 가장 최근 가입 확인 메일을 찾아
          이 브라우저에서 링크를 열어 주세요.
        </p>
        <p className={styles.hint}>메일이 보이지 않으면 스팸함을 확인해 주세요.</p>
        <div className={`${styles.form} ${styles.confirmationActions}`}>
          {error && <p role="alert" className={styles.error}>{error.message}</p>}
          {notice && <p role="status" className={styles.notice}>{notice}</p>}
          <button
            type="button"
            className={styles.primary}
            disabled={busy || isConfirmationResendCoolingDown}
            aria-describedby={isConfirmationResendCoolingDown ? `${id}-resend-wait` : undefined}
            onClick={resendConfirmationEmail}
          >
            {activeAction === "confirmation-resend"
              ? <LoadingIndicator label="인증 메일을 요청하는 중…" />
              : "인증 메일 다시 보내기"}
          </button>
          {isConfirmationResendCoolingDown && (
            <p id={`${id}-resend-wait`} className={styles.hint}>잠시 후 메일을 다시 보낼 수 있어요.</p>
          )}
          <div className={styles.links}>
            <button type="button" disabled={busy} onClick={() => returnToEmailForm(mode)}>
              {signup ? "이메일 주소 수정" : "로그인으로 돌아가기"}
            </button>
            {signup && (
              <button type="button" disabled={busy} onClick={() => returnToEmailForm("login")}>
                로그인으로 돌아가기
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return <>
    <h1 className={styles.title}>{signup ? "나만의 아카이브 시작하기" : "나의 장면을 이어서."}</h1>
    <p className={styles.description}>{signup ? "좋아한 영화와 나의 별점을 한곳에 모아보세요." : "로그인하면 내 영화 기록과 보고 싶은 영화를 다른 기기에서도 볼 수 있어요."}</p>
    <form method="post" ref={formRef} className={styles.form} onSubmit={submit} noValidate>
      {enabledSocialOptions.length > 0 && <>
        <div className={styles.socialSignIn}>
          {enabledSocialOptions.map(({ provider, label, pendingLabel, mark }) => (
            <button
              key={provider}
              type="button"
              className={styles.socialButton}
              data-provider={provider}
              data-connecting={activeAction === provider}
              onClick={() => startSocialSignIn(provider)}
              disabled={busy}
            >
              {activeAction === provider ? <LoadingIndicator label={pendingLabel} /> : <>
                <Image src={mark} width={18} height={18} alt="" unoptimized />
                {label}
              </>}
            </button>
          ))}
          {socialError && <p role="alert" className={styles.error}>{error.message}</p>}
        </div>
        <div className={styles.socialDivider}>또는 이메일로 계속하기</div>
      </>}
      {signup && <div className={styles.field}>
        <label htmlFor={`${id}-nickname`}>닉네임</label>
        <input id={`${id}-nickname`} name="nickname" autoComplete="nickname" placeholder="사용할 닉네임" required maxLength={30} value={nickname} onChange={event => { setNickname(event.target.value); setError(null); }} onBlur={() => touch("nickname")} disabled={busy} aria-invalid={!!fieldError("nickname")} aria-describedby={fieldError("nickname") ? `${id}-nickname-error` : undefined} />
        {fieldError("nickname") && <p id={`${id}-nickname-error`} className={styles.fieldError}>{fieldError("nickname")}</p>}
      </div>}
      <div className={styles.field}>
        <label htmlFor={`${id}-email`}>이메일</label>
        <input id={`${id}-email`} name="email" type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder="you@example.com" required maxLength={254} value={email} onChange={event => { setEmail(event.target.value); setError(null); setNotice(""); }} onBlur={() => touch("email")} disabled={busy} aria-invalid={!!fieldError("email")} aria-describedby={fieldError("email") ? `${id}-email-error` : signup ? `${id}-email-hint` : undefined} />
        {fieldError("email") ? <p id={`${id}-email-error`} className={styles.fieldError}>{fieldError("email")}</p> : signup && <p id={`${id}-email-hint`} className={styles.hint}>가입 확인 메일을 받을 수 있는 주소를 입력해 주세요.</p>}
      </div>
      <PasswordField key={`${mode}-password`} name="password" label="비밀번호" value={password} onChange={value => { setPassword(value); setError(null); }} onBlur={() => touch("password")} disabled={busy} signup={signup} error={fieldError("password")} hint={signup ? "8자 이상으로 입력해 주세요." : undefined} />
      {signup && <PasswordField key="password-confirm" name="passwordConfirm" label="비밀번호 확인" value={passwordConfirm} onChange={value => { setPasswordConfirm(value); setError(null); }} onBlur={() => touch("passwordConfirm")} disabled={busy} signup error={fieldError("passwordConfirm")} matched={passwordConfirm.length > 0 && password === passwordConfirm && !errors.password} />}
      {error && !socialError && <p role="alert" className={styles.error}>{error.message}</p>}
      {notice && <p role="status" className={styles.notice}>{notice}</p>}
      <button type="submit" className={styles.primary} disabled={busy}>{activeAction === "email" ? <LoadingIndicator label="처리 중…" /> : signup ? "회원가입" : "로그인"}</button>
      {signup && <p className={styles.hint}>가입 후 이메일 인증을 완료하면 나의 기록을 시작할 수 있어요.</p>}
      <div className={styles.links}>
        <button type="button" disabled={busy} onClick={() => changeMode(signup ? "login" : "signup")}>{signup ? "이미 계정이 있나요? 로그인" : "처음이신가요? 회원가입"}</button>
        {!signup && <button type="button" onClick={resetPassword} disabled={busy}>
          {activeAction === "password-reset" ? "재설정 메일 전송 중…" : "비밀번호 재설정"}
        </button>}
      </div>
    </form>
  </>;
}

function PasswordField({ name, label, value, onChange, onBlur, disabled, signup, error, hint, matched }: {
  name: "password" | "passwordConfirm"; label: string; value: string;
  onChange: (value: string) => void; onBlur: () => void; disabled: boolean; signup: boolean;
  error?: string; hint?: string; matched?: boolean;
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const message = error || (matched ? "비밀번호가 일치해요." : hint);
  return <div className={styles.field}>
    <label htmlFor={id}>{label}</label>
    <div className={styles.passwordInput}>
      <input id={id} name={name} type={visible ? "text" : "password"} autoComplete={signup ? "new-password" : "current-password"} autoCapitalize="none" spellCheck={false} minLength={signup ? 8 : 1} maxLength={128} required value={value} onChange={event => onChange(event.target.value)} onBlur={onBlur} disabled={disabled} aria-invalid={!!error} aria-describedby={message ? `${id}-message` : undefined} />
      <button type="button" className={styles.visibilityButton} aria-label={`${label} ${visible ? "숨기기" : "보기"}`} aria-pressed={visible} onClick={() => setVisible(current => !current)} disabled={disabled}>{visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}</button>
    </div>
    <p id={`${id}-message`} className={error ? styles.fieldError : matched ? styles.success : styles.hint} aria-live="polite">{message}</p>
  </div>;
}

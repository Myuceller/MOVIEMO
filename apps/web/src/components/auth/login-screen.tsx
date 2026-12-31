"use client";

import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";
import { validateAuthForm, validateEmail, type AuthField, type AuthMode } from "@/lib/supabase/auth-form";
import { fetchNicknameAvailable } from "@/lib/nickname-availability";
import { getSupabaseClient } from "@/lib/supabase/client";
import { createSignupCooldown } from "@/lib/supabase/signup-code";
import { authMessage } from "@/lib/supabase/auth-errors";
import { prepareLoginCallback, type LoginRequest } from "@/lib/login-action";
import { authCallbackUrl } from "@/lib/supabase/auth-return-path";
import { LanguagePicker } from "@/components/appearance/language-picker";
import { HomeLogo } from "@/components/layout/home-logo";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { AuthPosterImage } from "./auth-poster-image";
import { loginPosters, loginPosterSize, postersPerColumn, selectLoginPosters, type AuthPoster } from "./auth-posters";
import { SignupConfirmation } from "./signup-confirmation";
import { isCurrentSignupConsent } from "@/lib/signup-policy";
import { prepareSocialCallback, withEmailSignupConsent } from "@/lib/supabase/signup-intent";
import { emptySignupConsent, SignupAgreements } from "./signup-agreements";
import agreementStyles from "./signup-agreements.module.css";
import styles from "./auth.module.css";

type SocialProvider = "google" | "kakao";
type AuthAction = SocialProvider | "email" | "password-reset";
type AuthFormError = { action: AuthAction; message: string };

const socialSignInOptions = [
  {
    provider: "kakao",
    label: defineMessage("카카오 로그인"),
    pendingLabel: defineMessage("카카오에 연결 중…"),
    mark: "/images/kakao-login-mark.png",
  },
  {
    provider: "google",
    label: defineMessage("Google로 로그인"),
    pendingLabel: defineMessage("Google에 연결 중…"),
    mark: "/images/google-sign-in-mark.png",
  },
] as const;

const posterColumnCount = 4;
const reviewedWallDelayMs = 300;
const loginPosterTimeoutMs = 10_000;

function useLoginPosters() {
  const [posters, setPosters] = useState<readonly AuthPoster[] | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let isCurrentRequest = true;
    // 첫 줄은 즉시 보여 주고, 응답이 늦을 때만 나머지 기본 포스터까지 요청한다.
    const fallbackTimer = window.setTimeout(() => setPosters(loginPosters), reviewedWallDelayMs);
    const timeout = window.setTimeout(() => controller.abort(), loginPosterTimeoutMs);

    async function fetchLoginPosters() {
      let posterResponse: unknown;
      try {
        const response = await fetch("/api/movies/login-posters", {
          signal: controller.signal,
        });
        if (response.ok) posterResponse = await response.json();
      } catch {
        // 조회가 실패해도 미리 검토한 영화의 배치를 바꿔 보여준다.
      } finally {
        window.clearTimeout(fallbackTimer);
        window.clearTimeout(timeout);
      }

      if (isCurrentRequest) {
        const currentResponse = controller.signal.aborted ? undefined : posterResponse;
        setPosters(selectLoginPosters(currentResponse));
      }
    }

    void fetchLoginPosters();
    return () => {
      isCurrentRequest = false;
      window.clearTimeout(fallbackTimer);
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, []);

  return posters;
}

const kakaoProfileScope = "profile_nickname,profile_image";

export function SessionLoading({ label }: { label: string }) {
  return (
    <main id="main" className={styles.page}>
      <div className={styles.sessionLoading}>
        <LoadingIndicator label={label} />
      </div>
    </main>
  );
}

export function LoginScreen({ error }: { error: string | null }) {
  const { t } = useI18n();
  const [mode, setMode] = useState<AuthMode>("login");
  const posters = useLoginPosters();

  const posterColumns = Array.from({ length: posterColumnCount }, (_, columnIndex) => {
    const startIndex = columnIndex * postersPerColumn;
    return (posters ?? loginPosters).slice(startIndex, startIndex + postersPerColumn);
  });

  return (
    <main id="main" className={styles.page} data-mode={mode}>
      <div className={styles.collage} aria-hidden="true">
        {posterColumns.map((column, columnIndex) => (
          <div className={styles.collageColumn} key={columnIndex}>
            {column.map((poster, rowIndex) => {
              if (!posters && rowIndex > 0) return <span key={rowIndex} />;
              return (
                <AuthPosterImage
                  key={rowIndex}
                  poster={poster}
                  {...loginPosterSize}
                  isLeadingPoster={columnIndex === 0 && rowIndex === 0}
                />
              );
            })}
          </div>
        ))}
      </div>
      {mode === "login" && (
        <Link href="/" prefetch={false} className={styles.brand} aria-label={t("무비모 홈")}>
          <span className={styles.mark} aria-hidden="true"><i /><i /><i /><i /></span>{t("무비모")}
        </Link>
      )}
      <section className={styles.panel} aria-label={mode === "signup" ? t("회원가입") : t("로그인")}>
        <div className={styles.panelInner}>
          {mode === "signup" && (
            <header className={styles.signupHeader}>
              <HomeLogo />
              <span>{t("회원가입")}</span>
            </header>
          )}
          <LoginForm onModeChange={setMode} sessionError={error} />
        </div>
      </section>
    </main>
  );
}

interface LoginFormProps {
  onSuccess?: (userId: string) => void;
  onModeChange?: (mode: AuthMode) => void;
  request?: LoginRequest;
  submitLabel?: string;
  sessionError?: string | null;
}

export function LoginForm({ onSuccess, onModeChange, request, submitLabel, sessionError }: LoginFormProps) {
  function getCallbackUrl() {
    return prepareLoginCallback(authCallbackUrl(new URL(window.location.href)), request);
  }

  const { t } = useI18n();
  const [mode, setMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [nickname, setNickname] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [touched, setTouched] = useState<Partial<Record<AuthField, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [consent, setConsent] = useState(emptySignupConsent);
  const [showConsentError, setShowConsentError] = useState(false);
  const [activeAction, setActiveAction] = useState<AuthAction | null>(null);
  const pendingAction = useRef<AuthAction | null>(null);
  const [error, setError] = useState<AuthFormError | null>(null);
  const [notice, setNotice] = useState("");
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null);
  const [confirmationResendCooldown, setConfirmationResendCooldown] =
    useState<{ email: string; availableAtMs: number } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const shouldFocusEmail = useRef(false);
  const id = useId();
  const signup = mode === "signup";
  const busy = activeAction !== null;
  const socialError = error?.action === "google" || error?.action === "kakao";
  const errors = validateAuthForm(mode, { email, nickname, password, passwordConfirm });
  // 닉네임 중복 확인: 입력이 멈추면 자동으로 묻고, 확인하지 못했을 때는 가입을 막지 않는다.
  const [nicknameCheck, setNicknameCheck] = useState<{ name: string; result: "available" | "taken" | "unknown" } | null>(null);
  const trimmedNickname = nickname.trim();
  const nicknameStatus = !signup || errors.nickname || !trimmedNickname
    ? "idle"
    : nicknameCheck?.name === trimmedNickname ? nicknameCheck.result : "checking";
  const resendAvailableAtMs =
    confirmationResendCooldown && confirmationResendCooldown.email === confirmationEmail?.toLowerCase()
      ? confirmationResendCooldown.availableAtMs
      : 0;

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
    if (!signup || errors.nickname || !trimmedNickname || nicknameCheck?.name === trimmedNickname) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const available = await fetchNicknameAvailable(trimmedNickname, controller.signal);
        setNicknameCheck({ name: trimmedNickname, result: available ? "available" : "taken" });
      } catch {
        if (!controller.signal.aborted) setNicknameCheck({ name: trimmedNickname, result: "unknown" });
      }
    }, 500);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [signup, errors.nickname, trimmedNickname, nicknameCheck]);

  useEffect(() => {
    if (!confirmationEmail && shouldFocusEmail.current) {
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
    const showError = submitted || touched[field] || (field === "passwordConfirm" && passwordConfirm.length > 0);
    const message = errors[field];
    return showError && message ? t(message) : undefined;
  }
  function touch(field: AuthField) { setTouched(current => ({ ...current, [field]: true })); }

  function clearPasswordFields() {
    setPassword("");
    setPasswordConfirm("");
    setTouched({});
    setSubmitted(false);
  }

  function changeMode(next: AuthMode) {
    setConsent(emptySignupConsent());
    setShowConsentError(false);
    setMode(next);
    onModeChange?.(next);
    clearPasswordFields();
    setError(null);
    setNotice("");
    setConfirmationEmail(null);
  }

  function returnToEmailForm(next: AuthMode) {
    shouldFocusEmail.current = true;
    changeMode(next);
  }

  function showSignupConfirmation(emailAddress: string) {
    clearPasswordFields();
    setConfirmationEmail(emailAddress);
    // 미인증 로그인도 가입 확인 레이아웃을 쓰되, 수정하면 원래 폼으로 돌아간다.
    onModeChange?.("signup");
  }

  function checkSignupConsent() {
    if (!signup || isCurrentSignupConsent(consent)) return true;
    setShowConsentError(true);
    formRef.current?.querySelector<HTMLInputElement>('input[type="checkbox"]:not(:checked)')?.focus();
    return false;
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
    if (!checkSignupConsent()) return;
    beginAction("email");
    try {
      if (signup) {
        // 입력 직후 바로 가입을 눌러도, 가입 직전에 한 번 더 확인한다.
        const available = nicknameStatus === "available" ? true
          : nicknameStatus === "taken" ? false
          : await fetchNicknameAvailable(trimmedNickname).catch(() => true);
        if (!available) {
          setNicknameCheck({ name: trimmedNickname, result: "taken" });
          (formRef.current?.elements.namedItem("nickname") as HTMLInputElement | null)?.focus();
          return;
        }
      }
      const auth = getSupabaseClient().auth;
      const emailAddress = email.trim();
      const { data, error } = signup
        ? await withEmailSignupConsent(emailAddress, consent, () => auth.signUp({
          email: emailAddress,
          password,
          options: {
            emailRedirectTo: getCallbackUrl(),
            data: { display_name: nickname.trim() },
          },
        }))
        : await auth.signInWithPassword({ email: emailAddress, password });
      if (!signup && error?.code === "email_not_confirmed") {
        showSignupConfirmation(emailAddress);
        return;
      }
      if (error) throw error;
      if (data.session) {
        clearPasswordFields();
        onSuccess?.(data.session.user.id);
        return;
      }
      setConfirmationResendCooldown(createSignupCooldown(emailAddress));
      showSignupConfirmation(emailAddress);
    } catch (error) {
      setError({ action: "email", message: authMessage(error) });
    } finally {
      finishAction();
    }
  }

  async function startSocialSignIn(provider: SocialProvider) {
    if (pendingAction.current || !checkSignupConsent()) return;
    beginAction(provider);

    try {
      const { data, error } = await getSupabaseClient().auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: prepareSocialCallback(getCallbackUrl(), signup ? consent : undefined),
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
      setNotice(t("가입된 이메일이라면 비밀번호 재설정 안내가 도착합니다."));
    } catch (error) {
      setError({ action: "password-reset", message: authMessage(error) });
    } finally {
      finishAction();
    }
  }
  if (confirmationEmail) {
    return (
      <SignupConfirmation
        email={confirmationEmail}
        mode={mode}
        consent={signup ? consent : undefined}
        resendAvailableAtMs={resendAvailableAtMs}
        onStartCooldown={() => setConfirmationResendCooldown(createSignupCooldown(confirmationEmail))}
        onReturnToForm={returnToEmailForm}
        onVerified={onSuccess}
        getCallbackUrl={getCallbackUrl}
      />
    );
  }

  const showFieldErrors = signup || (!notice && !error && !busy);
  const emailError = showFieldErrors ? fieldError("email") : undefined;
  const passwordError = showFieldErrors ? fieldError("password") : undefined;
  const emailHintId = signup ? `${id}-email-hint` : undefined;
  const emailErrorId = `${id}-email-error`;
  const passwordErrorId = `${id}-password-error`;
  const showSessionError = !busy && !submitted && !notice && !emailError && !passwordError;
  const loginError = error?.message ?? (showSessionError ? sessionError : null);

  const modeLinks = (
    <div className={styles.links}>
      <button type="button" className={styles.switchMode} disabled={busy} onClick={() => changeMode(signup ? "login" : "signup")}><span>{signup ? t("이미 계정이 있나요?") : t("처음이신가요?")}</span><strong>{signup ? t("로그인") : t("회원가입")}</strong></button>
      {!signup && (
        <button type="button" onClick={resetPassword} disabled={busy}>
          {t("비밀번호 재설정")}
        </button>
      )}
    </div>
  );

  const socialSignIn = (
    <>
      <div className={styles.socialDivider}>{signup ? t("SNS 계정으로 간편 가입") : t("SNS 계정으로 간편 로그인")}</div>
      <div className={styles.socialSignIn}>
        {socialSignInOptions.map(({ provider, label, pendingLabel, mark }) => (
          <button
            key={provider}
            type="button"
            className={styles.socialButton}
            data-provider={provider}
            data-connecting={activeAction === provider}
            aria-label={t(label)}
            title={t(label)}
            onClick={() => startSocialSignIn(provider)}
            disabled={busy}
          >
            {activeAction === provider
              ? <LoadingIndicator compact label={t(pendingLabel)} />
              : <Image src={mark} width={26} height={26} alt="" unoptimized />}
          </button>
        ))}
        {signup && socialError && <p role="alert" className={styles.error}>{t(error.message)}</p>}
      </div>
    </>
  );

  return <>
    <div className={styles.language}><LanguagePicker /></div>
    <h1 className={styles.title}>{t("나만의")}{" "}<em>{t("영화 아카이브")}</em><br />{t("시작해볼까요?")}</h1>
    <form method="post" ref={formRef} className={styles.form} onSubmit={submit} noValidate>
      {signup && <div className={styles.field}>
        <label htmlFor={`${id}-nickname`}>{t("닉네임")}</label>
        <input id={`${id}-nickname`} name="nickname" autoComplete="nickname" placeholder={t("사용할 닉네임")} required maxLength={30} value={nickname} onChange={event => { setNickname(event.target.value); setError(null); }} onBlur={() => touch("nickname")} disabled={busy} aria-invalid={!!fieldError("nickname") || nicknameStatus === "taken"} aria-describedby={fieldError("nickname") ? `${id}-nickname-error` : nicknameStatus === "idle" || nicknameStatus === "unknown" ? undefined : `${id}-nickname-status`} />
        {fieldError("nickname")
          ? <p id={`${id}-nickname-error`} className={styles.fieldError}>{fieldError("nickname")}</p>
          : nicknameStatus !== "idle" && nicknameStatus !== "unknown" && <p id={`${id}-nickname-status`} aria-live="polite" className={nicknameStatus === "taken" ? styles.fieldError : nicknameStatus === "available" ? styles.success : styles.hint}>
            {nicknameStatus === "taken" ? t("이미 사용 중인 닉네임이에요.") : nicknameStatus === "available" ? t("사용할 수 있는 닉네임이에요.") : t("닉네임을 확인하는 중…")}
          </p>}
      </div>}
      <div className={styles.field}>
        <label htmlFor={`${id}-email`}>{t("이메일")}</label>
        <input
          id={`${id}-email`}
          name="email"
          type="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="you@example.com"
          required
          maxLength={254}
          value={email}
          onChange={event => {
            setEmail(event.target.value);
            setError(null);
            setNotice("");
          }}
          onBlur={() => touch("email")}
          disabled={busy}
          aria-invalid={!!emailError}
          aria-describedby={emailError ? emailErrorId : emailHintId}
        />
        {signup && (emailError
          ? <p id={emailErrorId} className={styles.fieldError}>{emailError}</p>
          : <p id={emailHintId} className={styles.hint}>{t("인증번호를 받을 이메일 주소를 입력해 주세요.")}</p>)}
      </div>
      <PasswordField
        key={`${mode}-password`}
        name="password"
        label={t("비밀번호")}
        value={password}
        onChange={value => {
          setPassword(value);
          setError(null);
          setNotice("");
        }}
        onBlur={() => touch("password")}
        disabled={busy}
        signup={signup}
        error={passwordError}
        loginErrorId={passwordErrorId}
        hint={signup ? t("8자 이상으로 입력해 주세요.") : undefined}
      />
      {signup && <PasswordField key="password-confirm" name="passwordConfirm" label={t("비밀번호 확인")} value={passwordConfirm} onChange={value => { setPasswordConfirm(value); setError(null); }} onBlur={() => touch("passwordConfirm")} disabled={busy} signup error={fieldError("passwordConfirm")} matched={passwordConfirm.length > 0 && password === passwordConfirm && !errors.password} />}
      {signup && (
        <SignupAgreements
          value={consent}
          onChange={setConsent}
          disabled={busy}
          showError={showConsentError && !isCurrentSignupConsent(consent)}
        />
      )}
      {signup && error && !socialError && <p role="alert" className={styles.error}>{t(error.message)}</p>}
      {!signup && (
        <div className={styles.loginFeedback}>
          {activeAction === "password-reset" && <LoadingIndicator size="small" label={t("재설정 메일 전송 중…")} />}
          {emailError && <p id={emailErrorId} role="alert" className={styles.fieldError}>{emailError}</p>}
          {passwordError && <p id={passwordErrorId} role="alert" className={styles.fieldError}>{passwordError}</p>}
          {loginError && <p role="alert" className={styles.error}>{t(loginError)}</p>}
          {notice && <p role="status">{notice}</p>}
        </div>
      )}
      <button type="submit" className={styles.primary} disabled={busy}>
        {activeAction === "email" && <LoadingIndicator label={t("처리 중…")} />}
        {activeAction !== "email" && (signup ? t("회원가입") : submitLabel ?? t("로그인"))}
      </button>
      {signup ? <>{socialSignIn}{modeLinks}</> : <>{modeLinks}{socialSignIn}</>}
      {!signup && (
        <p className={agreementStyles.loginNote}>
          {t("첫 소셜 로그인 시 가입 절차가 시작돼요.")}<br />
          <a href="/terms" target="_blank" rel="noopener noreferrer">{t("이용약관")}</a>
          {" · "}
          <a href="/privacy" target="_blank" rel="noopener noreferrer">{t("개인정보 처리방침")}</a>
        </p>
      )}
    </form>
  </>;
}

function PasswordField({ name, label, value, onChange, onBlur, disabled, signup, error, loginErrorId, hint, matched }: {
  name: "password" | "passwordConfirm"; label: string; value: string;
  onChange: (value: string) => void; onBlur: () => void; disabled: boolean; signup: boolean;
  error?: string; loginErrorId?: string; hint?: string; matched?: boolean;
}) {
  const { t } = useI18n();
  const id = useId();
  const [visible, setVisible] = useState(false);
  const message = error || (matched ? t("비밀번호가 일치해요.") : hint);
  const messageId = signup ? `${id}-message` : loginErrorId;
  return <div className={styles.field}>
    <label htmlFor={id}>{label}</label>
    <div className={styles.passwordInput}>
      <input id={id} name={name} type={visible ? "text" : "password"} autoComplete={signup ? "new-password" : "current-password"} autoCapitalize="none" spellCheck={false} minLength={signup ? 8 : 1} maxLength={128} required value={value} onChange={event => onChange(event.target.value)} onBlur={onBlur} disabled={disabled} aria-invalid={!!error} aria-describedby={message ? messageId : undefined} />
      <button type="button" className={styles.visibilityButton} aria-label={visible ? t("{label} 숨기기", { label }) : t("{label} 보기", { label })} aria-pressed={visible} onClick={() => setVisible(current => !current)} disabled={disabled}>{visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}</button>
    </div>
    {signup && <p id={messageId} className={error ? styles.fieldError : matched ? styles.success : styles.hint} aria-live="polite">{message}</p>}
  </div>;
}

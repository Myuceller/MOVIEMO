"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import type { Session } from "@supabase/supabase-js";
import { Eye, EyeOff, MailCheck } from "lucide-react";
import { getSceneLogBridge } from "@/lib/native-webview";
import { validateAuthForm, validateEmail, type AuthField, type AuthMode } from "@/lib/supabase/auth-form";
import { fetchMovies } from "@/lib/api/movies";
import { fetchNicknameAvailable } from "@/lib/nickname-availability";
import { getSupabaseClient } from "@/lib/supabase/client";
import { createAccountCandidate, getGuestSessionManager } from "@/lib/supabase/mobile-account";
import { requireGuestSession } from "@/lib/supabase/guest-session";
import { ConfirmArchiveMerge, GuestLinkOptions } from "./guest-link-options";
import { authMessage } from "@/lib/supabase/auth-errors";
import { authCallbackUrl } from "@/lib/supabase/auth-return-path";
import {
  createSocialLoginRequest,
  guestIdForIdentityLink,
  signInWithMobileBrowser,
  type SocialProvider,
} from "@/lib/supabase/social-login";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import styles from "./auth.module.css";

type AuthAction = SocialProvider | "email" | "password-reset" | "confirmation-resend";
type AuthFormError = { action: AuthAction; message: string };

const socialSignInOptions = [
  {
    provider: "kakao",
    label: "카카오 로그인",
    pendingLabel: "카카오에 연결 중…",
    mark: "/images/kakao-login-mark.png",
  },
  {
    provider: "google",
    label: "Google로 로그인",
    pendingLabel: "Google에 연결 중…",
    mark: "/images/google-sign-in-mark.png",
  },
] as const;

/** 포스터를 불러오기 전과, 불러오지 못했을 때 보여주는 기본 포스터. */
const samplePosters = ["past-lives", "whiplash", "perfect-days", "grand-budapest", "interstellar", "lalaland-backdrop"]
  .map(name => `/images/${name}.jpg`);
const posterColumnCount = 4;
const postersPerColumn = 5;
/** 이 수보다 적게 불러오면 벽이 허전해서 기본 포스터를 그대로 둔다. */
const minimumLivePosters = 8;

/** 포스터를 열마다 다른 자리부터 이어 붙여, 같은 줄이 나란히 보이지 않게 나눈다. */
function splitIntoColumns(posters: string[]): string[][] {
  return Array.from({ length: posterColumnCount }, (_, column) =>
    Array.from({ length: postersPerColumn }, (_, row) => posters[(column * postersPerColumn + row) % posters.length]));
}

function shuffle<Item>(items: Item[]): Item[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

/** 올해(가끔 작년) 인기 영화 중 무작위 페이지에서 포스터를 가져온다. 실패하면 기본 포스터를 쓴다. */
function usePosterWall() {
  const [wall, setWall] = useState(() => ({ columns: splitIntoColumns(samplePosters), isLive: false }));

  useEffect(() => {
    const controller = new AbortController();
    const releaseYear = new Date().getFullYear() - (Math.random() < 0.3 ? 1 : 0);
    const catalogPage = 1 + Math.floor(Math.random() * 3);
    fetchMovies("", catalogPage, controller.signal, undefined, { year: String(releaseYear) })
      .then(({ data }) => {
        const posters = data.flatMap(movie => movie.poster ? [movie.poster] : []);
        if (posters.length >= minimumLivePosters) setWall({ columns: splitIntoColumns(shuffle(posters)), isLive: true });
      })
      .catch(() => { /* 불러오지 못해도 기본 포스터로 충분하다. */ });
    return () => controller.abort();
  }, []);

  return wall;
}

const mobileLoginErrors = {
  unsupported: "Expo Go에서는 소셜 로그인을 사용할 수 없어요. SceneLog 개발 빌드에서 시도해 주세요.",
  insecure: "소셜 로그인에는 HTTPS 연결이 필요해요.",
  timeout: "로그인 대기 시간이 지났어요. 다시 시도해 주세요.",
  error: "소셜 로그인을 완료하지 못했어요. 다시 시도해 주세요.",
};
const confirmationResendDelayMs = 60_000;

export function LoginScreen({ error, checkingSession = false, guestId }: {
  error: string | null;
  checkingSession?: boolean;
  guestId?: string;
}) {
  const posterWall = usePosterWall();
  const [mode, setMode] = useState<AuthMode>("login");
  if (checkingSession) {
    return (
      <main id="main" className={styles.sessionLoading}>
        <LoadingIndicator label="계정을 확인하는 중…" />
      </main>
    );
  }

  return (
    <main id="main" className={styles.page} data-mode={mode}>
      {mode === "signup" && <p className={styles.signupLabel}>회원가입</p>}
      <div className={styles.collage} data-live={posterWall.isLive || undefined} aria-hidden="true">
        {posterWall.columns.map((column, columnIndex) => (
          <div className={styles.collageColumn} key={columnIndex}>
            {column.map((poster, rowIndex) => <Image key={`${rowIndex}-${poster}`} src={poster} width={160} height={240} sizes="160px" alt="" />)}
          </div>
        ))}
      </div>
      <Link href="/" prefetch={false} className={styles.brand} aria-label="SceneLog 홈">
        <span className={styles.mark} aria-hidden="true"><i /><i /><i /><i /></span>SceneLog
      </Link>
      <section className={styles.panel} aria-label="로그인">
        <div className={styles.panelInner}>
          {error && <p role="alert" className={styles.error}>{error}</p>}
          <LoginForm key={guestId} guestId={guestId} onModeChange={setMode} />
        </div>
      </section>
    </main>
  );
}

export function LoginForm({ onSuccess, onModeChange, guestId }: {
  onSuccess?: () => void;
  onModeChange?: (mode: AuthMode) => void;
  guestId?: string;
}) {
  const [showLinkOptions, setShowLinkOptions] = useState(Boolean(guestId));
  const [candidate, setCandidate] = useState<Session | null>(null);
  const [mode, setMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [nickname, setNickname] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [touched, setTouched] = useState<Partial<Record<AuthField, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [activeAction, setActiveAction] = useState<AuthAction | null>(null);
  const pendingAction = useRef<AuthAction | null>(null);
  const mobileSignIn = useRef<AbortController | null>(null);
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
  // 닉네임 중복 확인: 입력이 멈추면 자동으로 묻고, 확인하지 못했을 때는 가입을 막지 않는다.
  const [nicknameCheck, setNicknameCheck] = useState<{ name: string; result: "available" | "taken" | "unknown" } | null>(null);
  const trimmedNickname = nickname.trim();
  const nicknameStatus = !signup || errors.nickname || !trimmedNickname
    ? "idle"
    : nicknameCheck?.name === trimmedNickname ? nicknameCheck.result : "checking";
  const isConfirmationResendCoolingDown =
    confirmationResendCooldown !== null &&
    confirmationResendCooldown.email === confirmationEmail?.toLowerCase();

  useEffect(() => {
    function restoreSocialButtons(event: PageTransitionEvent) {
      const action = pendingAction.current;
      if (event.persisted && (action === "google" || action === "kakao")) {
        mobileSignIn.current?.abort();
        mobileSignIn.current = null;
        pendingAction.current = null;
        setActiveAction(null);
      }
    }

    window.addEventListener("pageshow", restoreSocialButtons);
    return () => {
      window.removeEventListener("pageshow", restoreSocialButtons);
      mobileSignIn.current?.abort();
    };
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

  async function getLoginAuth(linkUserId?: string) {
    const auth = getSupabaseClient().auth;
    if (linkUserId) {
      // 콜백을 검증할 때까지 이 화면에서 쓰는 세션과 앱 전체의 세션을 분리한다.
      const guest = await getGuestSessionManager().requireLinkableGuest(linkUserId);
      const candidateAuth = createAccountCandidate();
      const { data, error } = await candidateAuth.setSession(guest);
      if (error) throw error;
      if (data.user?.id !== linkUserId || !data.user.is_anonymous) {
        throw Object.assign(new Error(), { code: "account_changed" });
      }
      return candidateAuth;
    }
    if (guestId) {
      await requireGuestSession(auth, guestId);
      return createAccountCandidate();
    }
    // 화면을 연 뒤 다른 WebView가 익명 로그인을 마쳤을 수도 있다.
    const { data, error } = await auth.getSession();
    if (error) throw error;
    if (data.session?.user.is_anonymous) throw Object.assign(new Error(), { code: "account_changed" });
    return auth;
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
      const auth = await getLoginAuth();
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
      if (data.session && guestId) {
        setCandidate(data.session);
      } else if (data.session) {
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
    const bridge = getSceneLogBridge();
    const controller = bridge ? new AbortController() : null;
    mobileSignIn.current = controller;
    beginAction(provider);

    try {
      const linkUserId = showLinkOptions ? guestIdForIdentityLink(provider, guestId) : undefined;
      if (guestId && !bridge) throw Object.assign(new Error(), { code: "session_storage_unavailable" });
      const auth = await getLoginAuth(linkUserId);
      if (!bridge || !controller) {
        const { url } = await createSocialLoginRequest(auth, provider, authCallbackUrl(new URL(window.location.href)));
        window.location.assign(url);
        return;
      }

      const status = await signInWithMobileBrowser({
        auth,
        provider,
        origin: window.location.origin,
        bridge,
        eventTarget: window,
        signal: controller.signal,
        linkUserId,
      });
      if (controller.signal.aborted) return;
      if (status === "success" && guestId) {
        const { data, error } = await auth.getSession();
        if (error || !data.session) throw error ?? new Error("Missing account");
        if (linkUserId) {
          await getGuestSessionManager().acceptLinkedSession(linkUserId, data.session);
        } else {
          setCandidate(data.session);
        }
      } else if (status === "success") {
        onSuccess?.();
      } else if (status === "cancel") {
        setNotice("로그인을 취소했어요.");
      } else if (status === "error" && linkUserId) {
        setError({ action: provider, message: "연동을 완료하지 못했어요. 이미 가입한 계정이면 아래 ‘기존 계정으로 로그인’을 선택해 주세요." });
      } else {
        setError({ action: provider, message: mobileLoginErrors[status] });
      }
    } catch (error) {
      if (controller?.signal.aborted) return;
      setError({ action: provider, message: authMessage(error) });
    }
    mobileSignIn.current = null;
    finishAction();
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

  const modeLinks = (
    <div className={styles.links}>
      <button type="button" className={styles.switchMode} disabled={busy} onClick={() => changeMode(signup ? "login" : "signup")}><span>{signup ? "이미 계정이 있나요?" : "처음이신가요?"}</span><strong>{signup ? "로그인" : "회원가입"}</strong></button>
      {!signup && <button type="button" onClick={resetPassword} disabled={busy}>
        {activeAction === "password-reset" ? <LoadingIndicator size="small" label="재설정 메일 전송 중…" /> : "비밀번호 재설정"}
      </button>}
    </div>
  );

  if (guestId && candidate) {
    return <ConfirmArchiveMerge guestId={guestId} candidate={candidate} onCancel={() => setCandidate(null)} />;
  }
  if (guestId && showLinkOptions) {
    return <GuestLinkOptions
      activeAction={activeAction}
      error={error?.message}
      notice={notice}
      onLink={startSocialSignIn}
      onSignIn={() => {
        setShowLinkOptions(false);
        changeMode("login");
      }}
    />;
  }

  const socialSignIn = (
    <>
      <div className={styles.socialDivider}>SNS 계정으로 간편 {signup ? "가입" : "로그인"}</div>
      <div className={styles.socialSignIn}>
        {socialSignInOptions.map(({ provider, label, pendingLabel, mark }) => (
          <button
            key={provider}
            type="button"
            className={styles.socialButton}
            data-provider={provider}
            data-connecting={activeAction === provider}
            aria-label={label}
            title={label}
            onClick={() => startSocialSignIn(provider)}
            disabled={busy}
          >
            {activeAction === provider ? <LoadingIndicator label={pendingLabel} compact /> : <Image src={mark} width={26} height={26} alt="" unoptimized />}
          </button>
        ))}
        {socialError && <p role="alert" className={styles.error}>{error.message}</p>}
      </div>
    </>
  );

  return <>
    {guestId ? <>
      <h1 className={styles.title}>{signup ? "새 계정 만들기" : "기존 계정으로 로그인"}</h1>
      <p className={styles.description}>로그인 후 게스트 기록을 합칠 계정을 확인할 수 있어요.</p>
    </> : <h1 className={styles.title}>나만의 <em>영화 아카이브</em><br />시작해볼까요?</h1>}
    <form method="post" ref={formRef} className={styles.form} onSubmit={submit} noValidate>
      {signup && <div className={styles.field}>
        <label htmlFor={`${id}-nickname`}>닉네임</label>
        <input id={`${id}-nickname`} name="nickname" autoComplete="nickname" placeholder="사용할 닉네임" required maxLength={30} value={nickname} onChange={event => { setNickname(event.target.value); setError(null); }} onBlur={() => touch("nickname")} disabled={busy} aria-invalid={!!fieldError("nickname") || nicknameStatus === "taken"} aria-describedby={fieldError("nickname") ? `${id}-nickname-error` : nicknameStatus === "idle" || nicknameStatus === "unknown" ? undefined : `${id}-nickname-status`} />
        {fieldError("nickname")
          ? <p id={`${id}-nickname-error`} className={styles.fieldError}>{fieldError("nickname")}</p>
          : nicknameStatus !== "idle" && nicknameStatus !== "unknown" && <p id={`${id}-nickname-status`} aria-live="polite" className={nicknameStatus === "taken" ? styles.fieldError : nicknameStatus === "available" ? styles.success : styles.hint}>
            {nicknameStatus === "taken" ? "이미 사용 중인 닉네임이에요." : nicknameStatus === "available" ? "사용할 수 있는 닉네임이에요." : "닉네임을 확인하는 중…"}
          </p>}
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
      {signup ? <>{socialSignIn}{modeLinks}</> : <>{modeLinks}{socialSignIn}</>}
      {guestId && <button className={styles.returnLink} type="button" disabled={busy} onClick={() => {
        changeMode("login");
        setShowLinkOptions(true);
      }}>계정 연동으로 돌아가기</button>}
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

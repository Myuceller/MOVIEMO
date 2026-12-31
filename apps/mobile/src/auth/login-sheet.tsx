import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator, Image, KeyboardAvoidingView, Linking, Modal, Platform, useWindowDimensions,
  Pressable, ScrollView, StyleSheet, View,
} from "react-native";
import { Text, TextInput } from "../typography";
import { SafeAreaView } from "react-native-safe-area-context";
import type { Session } from "@supabase/supabase-js";
import Ionicons from "@expo/vector-icons/Ionicons";
import { createSignupCooldown, getResendSeconds, normalizeSignupCode, signupCodeLength } from "@moviemo/domain/signup-code";
import { createThemedStyles, useAppearance } from "../appearance";
import { createMobileAuthRedirect } from "../social-login";
import { LanguagePicker } from "../language";
import { LoginPosters } from "./login-posters";
import { hasDeviceRecords, type LocalArchive } from "../archive/device-archive";
import type { Account, SocialProvider } from "./account";
import { AppleSignInButton, nativeApple } from "./apple-native";
import { signInWithApple } from "./apple-sign-in";
import { nativeSocial } from "./social-native";
import { signInWithSocialProvider } from "./social-sign-in";
import { PendingAccount, ServiceInfo, SignupAgreements } from "./account-settings";
import { emptyAgreements, hasAllAgreements, prepareMembership, saveAgreements, type Agreements } from "./membership";
import { authorize, createAuthState } from "./browser";
import { authFailure } from "./config";
import {
  acceptGuestEmailLink, confirmEmailLink, requestGuestEmailLink, requireNickname, resendEmailChallenge,
  validSignupCode, validateEmail, validatePassword, verifyEmailCode, type EmailChallenge, type EmailClient,
} from "./email";
import { requirePasswordAccount } from "./login-methods";
import { authMessage } from "./messages";
import { failureCode } from "./recovery";
import { AlertHost, showAlert } from "../app-alert";

interface LoginProps {
  account: Account;
  deviceArchive: LocalArchive;
  guestId?: string;
  recoveryMember?: { id: string; email: string };
  onClose: () => void;
  onRetrySession: () => void;
}

type Screen =
  | { type: "backup" | "link" | "login" | "signup" | "recover" }
  | { type: "verify"; challenge: EmailChallenge }
  | { type: "password"; client: EmailClient; purpose: "signup" | "recovery"; userId: string }
  | { type: "confirm-backup"; member: Session; deviceRevision: number; summary: string }
  | { type: "consent"; member: Session }
  | { type: "pending" | "signup-pending" };

const titles: Record<Screen["type"], string> = {
  backup: defineMessage("기록 백업"),
  link: defineMessage("계정 연결"),
  login: defineMessage("기존 계정으로 로그인"),
  signup: defineMessage("이메일로 가입하기"),
  verify: defineMessage("메일을 확인해 주세요"),
  recover: defineMessage("비밀번호 재설정"),
  password: defineMessage("새 비밀번호"),
  "confirm-backup": defineMessage("이 계정에 백업할까요?"),
  consent: defineMessage("회원가입 마무리"),
  pending: defineMessage("이전 요청 결과를 확인해 주세요"),
  "signup-pending": defineMessage("가입 확인이 필요해요"),
};

function Button({ children, onPress, disabled, tone = "dark" }: {
  children: ReactNode;
  onPress: () => void;
  disabled: boolean;
  tone?: "light" | "dark" | "text";
}) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, styles[tone], (disabled || pressed) && styles.dim]}
    >
      <Text style={[styles.label, tone === "dark" && styles.white, tone === "text" && styles.linkLabel]}>{children}</Text>
    </Pressable>
  );
}

function ResendButton({ availableAtMs, disabled, onPress }: {
  availableAtMs: number;
  disabled: boolean;
  onPress: () => void;
}) {
  const { t } = useI18n();
  const [now, setNow] = useState(Date.now);
  const seconds = getResendSeconds(availableAtMs, now);
  const waiting = seconds > 0;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [waiting]);
  return (
    <Button tone="text" disabled={disabled || waiting} onPress={onPress}>
      {waiting ? t("메일 다시 받기 · {seconds}초 후", { seconds }) : t("메일 다시 받기")}
    </Button>
  );
}

/* eslint-disable @typescript-eslint/no-require-imports -- Metro는 정적 이미지 경로가 필요하다. */
const socialMarks = {
  kakao: require("../../../web/public/images/kakao-login-mark.png"),
  google: require("../../../web/public/images/google-sign-in-mark.png"),
};
/* eslint-enable @typescript-eslint/no-require-imports */

function LoginHeader({ collage, onClose, canClose, signup }: {
  collage?: boolean;
  onClose: () => void;
  canClose: boolean;
  signup?: boolean;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const { colors } = useAppearance();
  const { width, height } = useWindowDimensions();
  const posterHeight = Math.min(240, Math.max(96, height * 0.26));
  return (
    <View style={collage ? [styles.collage, { height: posterHeight }] : styles.plainHeader}>
      {collage && (
        <View style={styles.columns} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <LoginPosters compact={width <= 380} />
          <View style={styles.fade} />
        </View>
      )}
      <View style={styles.header}>
        <View style={styles.brandPill} accessible accessibilityLabel={t("무비모")}>
          <View style={styles.mark}>
            <View style={styles.dot} /><View style={styles.dot} />
            <View style={styles.dot} /><View style={styles.dot} />
          </View>
          <Text style={styles.brand}>{t("무비모")}</Text>
        </View>
        {signup && <Text style={styles.signupLabel}>{t("회원가입")}</Text>}
        {canClose && (
          <Pressable accessibilityRole="button" accessibilityLabel={t("닫기")} style={styles.close} onPress={onClose}>
            <Ionicons name="close" color={colors.text} size={23} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

function LoginTitle() {
  const { t } = useI18n();
  const styles = useStyles();
  return (
    <Text style={styles.title} accessibilityRole="header">
      {t("나만의")} <Text style={styles.emphasis}>{t("영화 아카이브")}</Text>{"\n"}{t("시작해볼까요?")}
    </Text>
  );
}

function SocialButtons({ busy, isLink, onSignIn }: {
  busy: boolean;
  isLink: boolean;
  onSignIn: (provider: SocialProvider) => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const providerLabels = {
    kakao: isLink ? t("카카오로 가입") : t("카카오로 로그인"),
    google: isLink ? t("Google로 가입") : t("Google로 로그인"),
  };
  return (
    <>
      <View style={styles.divider}>
        <View style={styles.rule} />
        <Text style={styles.dividerLabel}>{isLink ? t("소셜 계정으로 가입") : t("SNS 계정으로 간편 로그인")}</Text>
        <View style={styles.rule} />
      </View>
      <View style={styles.socialButtons}>
        {(["kakao", "google"] as const).map(provider => (
          <Pressable
            key={provider}
            accessibilityRole="button"
            accessibilityLabel={providerLabels[provider]}
            disabled={busy}
            onPress={() => onSignIn(provider)}
            style={({ pressed }) => [styles.provider, styles[provider], (busy || pressed) && styles.dim]}
          >
            <Image source={socialMarks[provider]} style={styles.providerMark} resizeMode="contain" />
          </Pressable>
        ))}
      </View>
    </>
  );
}

function PasswordField({ label, value, onChange, busy, login }: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  busy: boolean;
  login?: boolean;
}) {
  const styles = useStyles();
  const { colors } = useAppearance();
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);
  return (
    <View>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View>
        <TextInput
          style={[styles.input, { paddingRight: 48 }]}
          value={value}
          onChangeText={onChange}
          secureTextEntry={!visible}
          accessibilityLabel={label}
          autoComplete={login ? "current-password" : "new-password"}
          autoCapitalize="none"
          autoCorrect={false}
          editable={!busy}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={visible ? t("{label} 숨기기", { label }) : t("{label} 보기", { label })}
          style={styles.eye}
          disabled={busy}
          onPress={() => setVisible(!visible)}
        >
          <Ionicons name={visible ? "eye-off-outline" : "eye-outline"} color={colors.muted} size={19} />
        </Pressable>
      </View>
    </View>
  );
}

function BackupIntro() {
  const { t } = useI18n();
  const styles = useStyles();
  const { colors } = useAppearance();
  return (
    <View style={styles.intro}>
      <View style={styles.cloud}>
        <Ionicons name="cloud-upload-outline" size={29} color={colors.accent} />
      </View>
      <View style={styles.introCopy}>
        <Text style={styles.introTitle}>{t("휴대폰을 바꿔도 그대로")}</Text>
        <Text style={styles.introText}>{t("계정을 연결하면 별점과 감상, 찜을 다른 기기에서도 이어 볼 수 있어요.")}</Text>
      </View>
    </View>
  );
}

interface BackupUnavailableProps {
  loading: boolean;
  message?: string;
  onClose: () => void;
  onRetry: () => void;
  onRecover?: () => void;
}

export function BackupUnavailable({ loading, message, onClose, onRetry, onRecover }: BackupUnavailableProps) {
  const { t } = useI18n();
  const styles = useStyles();
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.fill}>
        <ScrollView contentContainerStyle={styles.body}>
          <LoginHeader onClose={onClose} canClose />
          <Text style={styles.title} accessibilityRole="header">{t(titles.backup)}</Text>
          <BackupIntro />
          {loading ? <ActivityIndicator color="#ff4b21" accessibilityLabel={t("계정 연결 준비 중")} /> : (
            <>
              <Text accessibilityRole="alert" style={styles.hint}>{message}</Text>
              <Button disabled={false} onPress={onRetry}>{t("다시 연결하기")}</Button>
              {onRecover && <Button disabled={false} tone="light" onPress={onRecover}>{t("인증 파일 복구 옵션")}</Button>}
            </>
          )}
          <Button disabled={false} tone="text" onPress={onClose}>{t("나중에 할게요")}</Button>
          <ServiceInfo />
        </ScrollView>
      </SafeAreaView>
      <AlertHost />
    </Modal>
  );
}

export function LoginSheet({ account, deviceArchive, guestId, recoveryMember, onClose, onRetrySession }: LoginProps) {
  const { t } = useI18n();
  const styles = useStyles();
  const { colors } = useAppearance();
  const [cooldown, setCooldown] = useState<ReturnType<typeof createSignupCooldown>>();
  const [resent, setResent] = useState(false);
  const recoveryLoginRequired = account.guests.recoveryLoginRequired;
  const signupLoginRequired = account.signupLoginRequired;
  const needsReauthentication = recoveryLoginRequired || signupLoginRequired;
  const firstScreen = guestId ? "link" : "backup";
  const [screen, setScreen] = useState<Screen>(() => {
    if (recoveryMember) return { type: "recover" };
    if (account.signupConsentMember) return { type: "consent", member: account.signupConsentMember };
    if (account.passwordSetupUserId) {
      return { type: "password", client: account.auth, purpose: "signup", userId: account.passwordSetupUserId };
    }
    return { type: needsReauthentication ? "login" : firstScreen };
  });
  const [agreements, setAgreements] = useState(emptyAgreements);
  const [email, setEmail] = useState(recoveryMember?.email ?? "");
  const [nickname, setNickname] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<AbortController | null>(null);
  const isLink = screen.type === "link";
  const isSignup = screen.type === "signup";
  const isGuestSignup = isSignup && Boolean(guestId);
  const isLogin = screen.type === "login" || screen.type === "backup";
  const showPassword = isLogin || (isSignup && !guestId) || screen.type === "password";
  const isSettingSignupPassword = screen.type === "password" && screen.purpose === "signup";
  const canGoBack = isLogin || isSignup || screen.type === "verify" || screen.type === "recover"
    || (screen.type === "password" && !isSettingSignupPassword);
  const canClose = !busy && screen.type !== "pending" && screen.type !== "signup-pending";
  const socialDisabled = busy || (isLink && !hasAllAgreements(agreements));
  const resendAtMs = screen.type === "verify" && cooldown?.email === screen.challenge.email.toLowerCase()
    ? cooldown.availableAtMs : 0;
  const isBackup = isLink || (isLogin && !guestId);
  const showSocial = isBackup || (isLogin && Boolean(guestId));
  const showEmail = isLogin || isSignup || screen.type === "recover";

  useEffect(() => () => pending.current?.abort(), []);

  function requestClose() {
    if (!canClose) return;
    if (!isSettingSignupPassword) {
      onClose();
      return;
    }
    showAlert(t("비밀번호 설정을 미룰까요?"), t("이메일 연결은 유지돼요. 나중에 로그인할 때 ‘비밀번호 재설정’에서 메일 인증을 받아 주세요."), [
      { text: t("계속 설정하기"), style: "cancel" },
      { text: t("나중에 설정하기"), onPress: onClose },
    ]);
  }

  function offerGuestAccount() {
    showAlert(t("게스트로 시작할까요?"), t("기기 기록은 따로 보관하고 새 게스트 계정으로 친구와 그룹을 이용해요. 기기 기록은 홈에서 백업을 선택할 때만 전송해요."), [
      { text: t("취소"), style: "cancel" },
      { text: t("게스트로 시작"), onPress: () => void run(async () => {
        if ((await deviceArchive.read()).backupTarget) throw authFailure("backup_target_changed");
        const guest = await account.guests.open();
        if (!guest) throw authFailure("anonymous_provider_disabled");
        onClose();
      }) },
    ]);
  }

  function show(next: Screen) {
    setPassword("");
    setRepeat("");
    setOtp("");
    setResent(false);
    setError("");
    setAgreements(emptyAgreements());
    setScreen(next);
  }

  async function run(action: (signal: AbortSignal) => Promise<void>) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError("");
    try {
      await action(controller.signal);
    } catch (reason) {
      if (controller.signal.aborted) return;
      if (failureCode(reason) === "legacy_guest_session") {
        onRetrySession();
        return;
      }
      if (failureCode(reason) === "merge_pending") show({ type: "pending" });
      else if (failureCode(reason) === "signup_pending") show({ type: "signup-pending" });
      else setError(authMessage(reason));
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  async function resumeSignup(member: Session, signal: AbortSignal, renewedAgreements?: Agreements) {
    const linked = await account.resumeGuestSignup(member, signal, renewedAgreements);
    if (signal.aborted) return;
    if (!linked) {
      show({ type: "consent", member });
    } else if (account.passwordSetupUserId === linked.user.id) {
      show({ type: "password", client: account.auth, purpose: "signup", userId: linked.user.id });
    } else {
      onClose();
    }
  }

  async function finish(member: Session, signal: AbortSignal, accepted?: Agreements) {
    if (signal.aborted) return;
    if (signupLoginRequired) {
      await resumeSignup(member, signal);
      return;
    }
    const status = await prepareMembership(account.origin, member, signal, accepted);
    if (signal.aborted) return;
    if (status === "consent") {
      if (recoveryLoginRequired) throw authFailure("merge_conflict");
      show({ type: "consent", member });
      return;
    }
    await connectApprovedMember(member, signal);
  }

  async function connectApprovedMember(member: Session, signal: AbortSignal) {
    if (signal.aborted) return;
    if (guestId) {
      if (member.user.id === guestId && !recoveryLoginRequired) {
        await account.guests.acceptLinkedSession(guestId, member);
      } else {
        const device = await deviceArchive.read();
        if (signal.aborted) return;
        if (device.backupTarget === JSON.stringify([account.project, guestId])) {
          throw authFailure("device_backup_pending");
        }
        const session = await account.acceptSession(member, guestId);
        if (session.user.is_anonymous && !signal.aborted) {
          showAlert(t("이전 요청이 처리되지 않아 게스트로 계속 이용해요."));
        }
      }
      if (!signal.aborted) onClose();
      return;
    }
    const device = await deviceArchive.read();
    if (signal.aborted) return;
    if (hasDeviceRecords(device)) {
      const summary = t("관람 기록 {entries}건과 찜 {saved}편", {
        entries: device.archive.logs.length,
        saved: device.archive.watchlist.length,
      });
      show({ type: "confirm-backup", member, deviceRevision: device.revision, summary });
      return;
    }
    await connectDevice(member, device.revision);
    onClose();
  }

  function connectApple() {
    void run(async signal => {
      const signup = isLink && guestId ? { guestId, agreements } : undefined;
      const member = await signInWithApple(account, nativeApple, signal, signup);
      if (!member) return;
      if (signup) onClose();
      else await finish(member, signal);
    });
  }

  function confirmBrowserLogin(provider: SocialProvider) {
    const reason = provider === "kakao"
      ? t("이 기기에서 카카오톡으로 로그인할 수 없어요.")
      : t("이 기기에서 Google 계정 선택창을 열 수 없어요.");
    return new Promise<boolean>(resolve => {
      showAlert(reason, t("브라우저에서 로그인을 계속할까요?"), [
        { text: t("취소"), style: "cancel", onPress: () => resolve(false) },
        { text: t("브라우저로 계속"), onPress: () => resolve(true) },
      ]);
    });
  }

  function social(provider: SocialProvider) {
    void run(async signal => {
      const signup = isLink && guestId ? { guestId, agreements, signal } : undefined;
      const member = await signInWithSocialProvider({
        account, provider, client: nativeSocial, signal, signup,
        confirmBrowserLogin,
        openBrowser: () => account.signInWithProvider(
          provider, createAuthState(), request => authorize(account, request, signal), signup,
        ),
      });
      if (!member || signal.aborted) return;
      if (signup) onClose();
      else await finish(member, signal);
    });
  }

  async function linkEmail(challenge: EmailChallenge, member: Session, signal: AbortSignal) {
    const linked = await acceptGuestEmailLink(account, challenge, member, signal);
    if (!linked || signal.aborted) return;
    show({ type: "password", client: account.auth, purpose: "signup", userId: linked.user.id });
  }

  function submitEmail() {
    void run(async signal => {
      if (screen.type === "password") {
        validatePassword(password, repeat);
        const { data } = await screen.client.getSession();
        if (signal.aborted) return;
        requirePasswordAccount(data.session?.user, screen.userId);
        const { error } = await screen.client.updateUser({ password });
        if (error) throw error;
        if (recoveryMember) {
          onClose();
          showAlert(t("비밀번호를 변경했어요."));
        } else if (isSettingSignupPassword) onClose();
        else show({ type: "login" });
        return;
      }
      const address = email.trim();
      validateEmail(address);
      const state = createAuthState();
      if (isSignup && !hasAllAgreements(agreements)) throw authFailure("CONSENT_REQUIRED");
      if (isSignup && guestId) {
        const client = await account.createLinkCandidate({ guestId, agreements });
        const challenge: EmailChallenge = {
          client, email: address, state, purpose: "signup", guestId, agreements,
        };
        const linked = await requestGuestEmailLink(challenge, account.origin);
        if (linked) {
          await linkEmail(challenge, linked, signal);
          return;
        }
        setCooldown(createSignupCooldown(address));
        show({ type: "verify", challenge });
        return;
      }
      const client = account.createCandidate();
      const redirectTo = createMobileAuthRedirect(account.origin, state).href;
      const challenge = { client, email: address, state };
      if (screen.type === "recover") {
        const { error } = await client.resetPasswordForEmail(address, { redirectTo });
        if (error) throw error;
        setCooldown(createSignupCooldown(address));
        show({ type: "verify", challenge: { ...challenge, purpose: "recovery" } });
        return;
      }
      if (isSignup) {
        validatePassword(password, repeat);
        await requireNickname(account.origin, nickname);
      }
      const result = isSignup
        ? await client.signUp({
          email: address, password,
          options: { data: { display_name: nickname.trim() }, emailRedirectTo: redirectTo },
        })
        : await client.signInWithPassword({ email: address, password });
      if (result.error && result.error.code !== "email_not_confirmed") throw result.error;
      const accepted = isSignup ? agreements : undefined;
      if (result.data.session) {
        const sameAddress = result.data.session.user.email?.toLowerCase() === address.toLowerCase();
        await finish(result.data.session, signal, sameAddress ? accepted : undefined);
        return;
      }
      if (isSignup) setCooldown(createSignupCooldown(address));
      show({ type: "verify", challenge: { ...challenge, purpose: "signup", agreements: accepted } });
    });
  }

  function verify(challenge: EmailChallenge, code: string, link?: string) {
    void run(async signal => {
      let member: Session | null;
      try {
        member = link ? await confirmEmailLink(challenge, link) : await verifyEmailCode(challenge, code);
      } catch (reason) {
        setOtp("");
        throw reason;
      }
      if (!member) return;
      if (challenge.purpose === "recovery") {
        if (recoveryMember) requirePasswordAccount(member.user, recoveryMember.id);
        show({ type: "password", client: challenge.client, purpose: "recovery", userId: member.user.id });
        return;
      }
      if (challenge.guestId) {
        await linkEmail(challenge, member, signal);
        return;
      }
      const sameAddress = member.user.email?.toLowerCase() === challenge.email.toLowerCase();
      await finish(member, signal, sameAddress ? challenge.agreements : undefined);
    });
  }

  function changeCode(challenge: EmailChallenge, input: string) {
    if (pending.current) return;
    const code = challenge.purpose === "signup" ? normalizeSignupCode(input) : input;
    if (challenge.purpose === "signup" && (code.length > signupCodeLength || /\D/.test(code))) {
      setError(t("숫자 6자리만 입력해 주세요."));
      return;
    }
    setError("");
    setOtp(code);
    if (challenge.purpose === "signup" && validSignupCode(code)) verify(challenge, code);
  }

  useEffect(() => {
    if (screen.type !== "verify") return;
    const listener = Linking.addEventListener("url", ({ url }) => verify(screen.challenge, "", url));
    return () => listener.remove();
  });

  function resend(challenge: EmailChallenge) {
    void run(async () => {
      try {
        const next = await resendEmailChallenge(challenge, account.origin, createAuthState(), resendAtMs);
        if (!next) return;
        setCooldown(createSignupCooldown(challenge.email));
        show({ type: "verify", challenge: next });
        setResent(true);
      } catch (reason) {
        if (["over_email_send_rate_limit", "over_request_rate_limit"].includes(failureCode(reason))) {
          setCooldown(createSignupCooldown(challenge.email));
        }
        throw reason;
      }
    });
  }

  function connectDevice(member: Session, approvedRevision: number) {
    if (member.user.is_anonymous || !member.user.id) throw authFailure("account_changed");
    const target = { project: account.project, userId: member.user.id, accessToken: member.access_token };
    return deviceArchive.connect(target, approvedRevision, async () => {
      await account.acceptSession(member);
    });
  }

  function signInWithoutUploading() {
    if (screen.type !== "confirm-backup" || guestId) return;
    void run(async () => {
      // 백업 동의를 미루면 이 기기의 원본은 그대로 두고 회원 세션만 연결한다.
      await account.acceptSession(screen.member);
      onClose();
    });
  }

  function backUpDeviceRecords() {
    if (screen.type !== "confirm-backup" || guestId) return;
    void run(async () => {
      await connectDevice(screen.member, screen.deviceRevision);
      onClose();
    });
  }

  return (
    <Modal visible animationType="slide" onRequestClose={requestClose}>
      <SafeAreaView style={styles.fill}>
        <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : "height"}>
          <ScrollView key={screen.type} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
            <LoginHeader collage={isLogin || isLink} onClose={requestClose} canClose={canClose} signup={isSignup} />
            {(isLogin || isSignup || isLink) && <LanguagePicker />}
            {(isLogin && !guestId) || isSignup
              ? <LoginTitle />
              : <Text style={styles.title} accessibilityRole="header">
                {t(titles[screen.type])}
              </Text>}
            {isLink && (
              <>
                <Text style={styles.hint}>
                  {t("여기서 새로 가입하면 지금 쓰는 게스트의 기록과 친구, 그룹을 웹과 다른 기기에서도 그대로 이용할 수 있어요.")}
                </Text>
                <Button disabled={busy} onPress={() => show({ type: "signup" })}>{t("이메일로 가입하기")}</Button>
                <Button disabled={busy} tone="light" onPress={() => show({ type: "login" })}>{t("기존 계정으로 로그인")}</Button>
                <Text style={styles.hint}>{t("소셜 계정으로 처음 가입하려면 아래 항목을 확인해 주세요.")}</Text>
                <SignupAgreements value={agreements} onChange={setAgreements} disabled={busy} />
              </>
            )}
            {isLogin && signupLoginRequired && (
              <Text style={styles.hint}>
                {t("가입할 때 인증한 계정으로 다시 로그인해 주세요. 이메일로 가입하고 비밀번호를 아직 정하지 않았다면 ‘비밀번호 재설정’을 눌러 주세요.")}
              </Text>
            )}
            {isLogin && recoveryLoginRequired && (
              <Text style={styles.hint}>{t("이전 요청 결과를 확인하려면 당시 선택한 계정으로 다시 로그인해 주세요.")}</Text>
            )}
            {isLogin && guestId && !needsReauthentication && (
              <Text style={styles.hint}>
                {t("게스트 기록과 친구, 그룹은 기존 계정과 별도로 유지돼요. 이 기기에 유효한 게스트 인증 정보가 있으면 로그아웃할 때 원래 게스트로 돌아와요.")}
              </Text>
            )}
            {screen.type === "signup-pending" && (
              <>
                <Text style={styles.hint}>{t("인증을 마쳤어요. 연결 상태를 확인한 뒤 같은 계정의 가입 동의를 다시 저장해 주세요.")}</Text>
                <Button disabled={busy} onPress={onRetrySession}>{t("가입 확인 다시 시도")}</Button>
              </>
            )}
            {screen.type === "consent" && (
              <PendingAccount
                member={screen.member}
                origin={account.origin}
                onExit={onClose}
                onWithdrawn={account.clearWithdrawnSignup}
                busy={busy}
                setBusy={setBusy}
                onAccept={value => void run(async signal => {
                  if (signupLoginRequired) return resumeSignup(screen.member, signal, value);
                  await saveAgreements(account.origin, screen.member, value);
                  await connectApprovedMember(screen.member, signal);
                })}
              />
            )}
            {screen.type === "confirm-backup" && (
              <>
                <Text style={styles.introTitle}>
                  {screen.member.user.email || screen.member.user.user_metadata?.name || t("인증한 계정")}
                </Text>
                <Text style={styles.hint}>
                  {t("{summary}을 기존 기록에 더해요. 별점과 감상은 이 계정의 공개 설정에 따라 친구나 다른 사람에게 보일 수 있어요.", { summary: screen.summary })}
                </Text>
                <Text style={styles.hint}>
                  {t("컬렉션이 비공개여도 기존 계정의 기본 티어표를 공유하고 있다면 새로 합친 영화와 등급이 그 표에 자동으로 추가될 수 있어요.")}
                </Text>
                <Button disabled={busy} onPress={backUpDeviceRecords}>{t("기기 기록 백업하기")}</Button>
                <Button disabled={busy} tone="text" onPress={signInWithoutUploading}>
                  {t("백업은 나중에 하고 로그인")}
                </Button>
              </>
            )}
            {screen.type === "pending" && (
              <>
                <Text style={styles.hint}>{t("이전 버전에서 요청한 기록 이전이 완료됐는지만 확인해요. 새로 기록을 옮기지 않아요.")}</Text>
                <Button disabled={busy} onPress={onRetrySession}>{t("결과 다시 확인")}</Button>
              </>
            )}
            {showEmail && (
              <>
                {isSignup && !guestId && (
                  <View>
                    <Text style={styles.fieldLabel}>{t("닉네임")}</Text>
                    <TextInput style={styles.input} value={nickname} onChangeText={setNickname}
                      accessibilityLabel={t("닉네임")} placeholder={t("사용할 닉네임")} placeholderTextColor={colors.muted}
                      maxLength={30} editable={!busy} />
                  </View>
                )}
                <View>
                  <Text style={styles.fieldLabel}>{t("이메일")}</Text>
                  <TextInput style={styles.input} value={email} onChangeText={setEmail} accessibilityLabel={t("이메일")}
                    placeholder="you@example.com" placeholderTextColor={colors.muted} autoComplete="email" autoCorrect={false}
                    keyboardType="email-address" autoCapitalize="none" editable={!busy && !recoveryMember} />
                  {isSignup && <Text style={styles.fieldHint}>{t("인증번호를 받을 이메일 주소를 입력해 주세요.")}</Text>}
                </View>
              </>
            )}
            {isGuestSignup && <Text style={styles.hint}>{t("현재 닉네임은 유지돼요. 이메일 인증 후 비밀번호를 설정해 주세요.")}</Text>}
            {isSettingSignupPassword && (
              <Text style={styles.hint}>{t("이메일을 연결했어요. 다른 기기에서도 로그인할 수 있도록 비밀번호를 설정해 주세요.")}</Text>
            )}
            {showPassword && (
              <PasswordField key={screen.type} label={t("비밀번호")} value={password} onChange={setPassword} busy={busy} login={isLogin} />
            )}
            {((isSignup && !guestId) || screen.type === "password") && (
              <>
                <Text style={styles.fieldHint}>{t("8자 이상으로 입력해 주세요.")}</Text>
                <PasswordField label={t("비밀번호 확인")} value={repeat} onChange={setRepeat} busy={busy} />
              </>
            )}
            {isSignup && (
              <SignupAgreements value={agreements} onChange={setAgreements} disabled={busy} />
            )}
            {(showEmail || screen.type === "password") && (
              <Button disabled={busy || (isSignup && !hasAllAgreements(agreements))} onPress={submitEmail}>
                {isLogin ? t("로그인") : t(titles[screen.type])}
              </Button>
            )}
            {screen.type === "verify" && (
              <>
                <Text style={styles.hint}>
                  {screen.challenge.purpose === "signup"
                    ? t("{email}로 온 인증번호 6자리를 입력해 주세요.", { email: screen.challenge.email })
                    : t("{email}로 온 인증번호를 입력해 주세요.", { email: screen.challenge.email })}
                  {(screen.challenge.purpose === "recovery" || screen.challenge.guestId) && " " + t("메일에 확인 링크가 있다면 이 화면을 열어 둔 채 눌러 주세요.")}
                </Text>
                {resent && <Text accessibilityLiveRegion="polite" style={styles.hint}>{t("다시 보냈어요. 최근 메일을 확인해 주세요.")}</Text>}
                <TextInput accessibilityLabel={t("인증번호")} autoComplete="one-time-code" keyboardType="number-pad"
                  value={otp} onChangeText={input => changeCode(screen.challenge, input)} editable={!busy}
                  style={styles.input} placeholder={t("인증번호")} placeholderTextColor={colors.muted} />
                <Button disabled={busy || !otp.trim()} onPress={() => verify(screen.challenge, otp)}>{t("인증번호 확인")}</Button>
                <ResendButton key={resendAtMs} availableAtMs={resendAtMs} disabled={busy} onPress={() => resend(screen.challenge)} />
              </>
            )}
            {busy && <ActivityIndicator color="#ff4b21" />}
            {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
            {isLogin && (
              <View style={styles.row}>
                {!needsReauthentication && (
                  <Button disabled={busy} tone="text" onPress={() => show({ type: guestId ? "link" : "signup" })}>
                    {t("처음이신가요?")}　<Text style={styles.underline}>{t("회원가입")}</Text>
                  </Button>
                )}
                <Button disabled={busy} tone="text" onPress={() => show({ type: "recover" })}>{t("비밀번호 재설정")}</Button>
              </View>
            )}
            {showSocial && (
              <>
                <SocialButtons busy={socialDisabled} isLink={isLink} onSignIn={social} />
                <AppleSignInButton disabled={socialDisabled} onPress={connectApple} />
                {!needsReauthentication && (
                  <Text style={styles.loginNote}>
                    {isLink ? t("이미 가입한 소셜 계정은 ‘기존 계정으로 로그인’을 선택해 주세요.") : t("첫 소셜 로그인 시 가입 절차가 시작돼요.")}
                  </Text>
                )}
              </>
            )}
            {isBackup && (
              <>
                {!isLink && (
                  <>
                    <BackupIntro />
                    <Text style={styles.hint}>{t("연결 전에는 이 기기에만 기록이 남아요. 앱을 삭제하기 전에 백업해 주세요.")}</Text>
                    <Button disabled={busy} tone="light" onPress={offerGuestAccount}>{t("가입 없이 친구·그룹 이용하기")}</Button>
                  </>
                )}
                <Button disabled={busy} tone="text" onPress={onClose}>{t("나중에 할게요")}</Button>
                <ServiceInfo />
              </>
            )}
            {!recoveryMember && !isBackup && canGoBack && !(isLogin && needsReauthentication) && (
              <Button disabled={busy} tone="text" onPress={() => show({ type: isLogin ? firstScreen : "login" })}>
                {isLogin ? t("계정 연결로 돌아가기") : t("로그인으로 돌아가기")}
              </Button>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
      <AlertHost />
    </Modal>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.card },
  body: { paddingHorizontal: 24, paddingBottom: 36, gap: 10, width: "100%", maxWidth: 488, alignSelf: "center" },
  collage: { marginHorizontal: -24, overflow: "hidden", marginBottom: -12 },
  columns: { ...StyleSheet.absoluteFill, flexDirection: "row", gap: 10, paddingLeft: 14 },
  fade: {
    position: "absolute", height: 96, bottom: 0, left: 0, right: 0,
    experimental_backgroundImage: "linear-gradient(to bottom, " + colors.card + "00, " + colors.card + "8c 40%, " +
      colors.card + "eb 78%, " + colors.card + ")",
  },
  plainHeader: { marginHorizontal: -24, paddingBottom: 10 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 18, paddingTop: 14 },
  brandPill: {
    flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6, paddingLeft: 11,
    paddingRight: 14, borderRadius: 30, backgroundColor: colors.card + "ee",
  },
  mark: { width: 26, height: 26, padding: 5, borderRadius: 7, flexDirection: "row", flexWrap: "wrap", gap: 3, backgroundColor: colors.accent },
  dot: { width: 6, height: 6, backgroundColor: "white", borderRadius: 3 },
  brand: { fontWeight: "800", color: colors.text, fontSize: 20, letterSpacing: -0.8 },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center", backgroundColor: colors.card + "ee", borderRadius: 22 },
  signupLabel: { flex: 1, textAlign: "right", color: colors.muted, fontSize: 15, fontWeight: "700" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 },
  title: { fontSize: 29, lineHeight: 35, fontWeight: "800", letterSpacing: -1.3, color: colors.text, marginBottom: 6 },
  emphasis: { color: colors.accent },
  intro: {
    flexDirection: "row", alignItems: "center", gap: 12, padding: 14,
    borderRadius: 16, backgroundColor: colors.notice, marginTop: 6,
  },
  cloud: {
    width: 42, height: 42, alignItems: "center", justifyContent: "center",
    backgroundColor: colors.card, borderRadius: 21,
  },
  introCopy: { flex: 1 },
  introTitle: { fontSize: 15, color: colors.text, fontWeight: "800" },
  introText: { fontSize: 13, lineHeight: 20, color: colors.secondary, marginTop: 4 },
  hint: { fontSize: 14, lineHeight: 22, color: colors.secondary, marginBottom: 4 },
  button: { minHeight: 54, borderRadius: 30, justifyContent: "center", alignItems: "center", paddingHorizontal: 15 },
  dark: { backgroundColor: colors.action, marginTop: 8 },
  light: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  text: { backgroundColor: "transparent", minHeight: 44, paddingHorizontal: 0 },
  dim: { opacity: 0.55 },
  white: { color: colors.onAction },
  label: { fontWeight: "700", fontSize: 16, color: colors.text },
  linkLabel: { fontSize: 13, fontWeight: "600", color: colors.secondary },
  underline: { color: colors.text, textDecorationLine: "underline", fontWeight: "800" },
  divider: { alignItems: "center", flexDirection: "row", gap: 12, marginVertical: 4 },
  dividerLabel: { fontSize: 12, color: colors.muted },
  rule: { height: 1, flex: 1, backgroundColor: colors.border },
  socialButtons: { flexDirection: "row", gap: 16, alignItems: "center", justifyContent: "center" },
  provider: { width: 52, height: 52, borderRadius: 26, justifyContent: "center", alignItems: "center" },
  providerMark: { width: 26, height: 26 },
  google: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#747775" },
  kakao: { backgroundColor: "#fee500" },
  loginNote: { color: colors.muted, fontSize: 12, lineHeight: 20, textAlign: "center" },
  fieldLabel: { fontSize: 12, fontWeight: "700", color: colors.muted, marginBottom: 2 },
  fieldHint: { fontSize: 12, lineHeight: 18, color: colors.muted, marginTop: 4 },
  input: {
    minHeight: 46, fontSize: 17, paddingVertical: 10, paddingHorizontal: 0, color: colors.text,
    borderBottomWidth: 1.5, borderBottomColor: colors.border,
  },
  eye: { position: "absolute", top: 0, right: 0, width: 44, bottom: 0, justifyContent: "center", alignItems: "center" },
  error: { color: colors.error, fontSize: 15, lineHeight: 22 },
}));

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator, Image, KeyboardAvoidingView, Linking, Modal, Platform, useWindowDimensions,
  Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { Session } from "@supabase/supabase-js";
import Ionicons from "@expo/vector-icons/Ionicons";
import { createSignupCooldown, getResendSeconds, normalizeSignupCode, signupCodeLength } from "@moviemo/domain/signup-code";
import { createThemedStyles, useAppearance } from "../appearance";
import { LoginPosters } from "./login-posters";
import { hasDeviceRecords, type LocalArchive } from "../archive/device-archive";
import type { Account, SocialProvider } from "./account";
import { AppleSignInButton, nativeApple } from "./apple-native";
import { signInWithApple } from "./apple-sign-in";
import { PendingAccount, ServiceInfo, SignupAgreements } from "./account-settings";
import { emptyAgreements, hasAllAgreements, prepareMembership, saveAgreements, type Agreements } from "./membership";
import { authorize, createAuthState } from "./browser";
import { authFailure } from "./config";
import {
  confirmEmailLink, requireNickname, resendEmailChallenge, validSignupCode, validateEmail, validatePassword, verifyEmailCode,
  type EmailChallenge, type EmailClient,
} from "./email";
import { authMessage } from "./messages";
import { failureCode } from "./recovery";

interface LoginProps {
  account: Account;
  deviceArchive: LocalArchive;
  guestId?: string;
  onClose: () => void;
  onResumeMerge: () => void;
}

type Screen =
  | { type: "backup" | "link" | "login" | "signup" | "recover" }
  | { type: "verify"; challenge: EmailChallenge }
  | { type: "password"; client: EmailClient }
  | { type: "merge"; member: Session; deviceRevision?: number; summary?: string }
  | { type: "consent"; member: Session }
  | { type: "pending" };

const titles: Record<Screen["type"], string> = {
  backup: "기록 백업",
  link: "기록 백업",
  login: "기존 계정 연결",
  signup: "이메일로 가입하기",
  verify: "메일을 확인해 주세요",
  recover: "비밀번호 재설정",
  password: "새 비밀번호",
  merge: "이 계정에 백업할까요?",
  consent: "회원가입 마무리",
  pending: "기록 이전 확인이 필요해요",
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
      {waiting ? `메일 다시 받기 · ${seconds}초 후` : "메일 다시 받기"}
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
        <View style={styles.brandPill} accessible accessibilityLabel="무비모">
          <View style={styles.mark}>
            <View style={styles.dot} /><View style={styles.dot} />
            <View style={styles.dot} /><View style={styles.dot} />
          </View>
          <Text style={styles.brand}>무비모</Text>
        </View>
        {signup && <Text style={styles.signupLabel}>회원가입</Text>}
        {canClose && (
          <Pressable accessibilityRole="button" accessibilityLabel="닫기" style={styles.close} onPress={onClose}>
            <Ionicons name="close" color={colors.text} size={23} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

function LoginTitle() {
  const styles = useStyles();
  return (
    <Text style={styles.title} accessibilityRole="header">
      나만의 <Text style={styles.emphasis}>영화 아카이브</Text>{"\n"}시작해볼까요?
    </Text>
  );
}

function SocialButtons({ busy, onSignIn }: {
  busy: boolean;
  onSignIn: (provider: SocialProvider) => void;
}) {
  const styles = useStyles();
  return (
    <>
      <View style={styles.divider}>
        <View style={styles.rule} />
        <Text style={styles.dividerLabel}>SNS 계정으로 간편 로그인</Text>
        <View style={styles.rule} />
      </View>
      <View style={styles.socialButtons}>
        {(["kakao", "google"] as const).map(provider => (
          <Pressable
            key={provider}
            accessibilityRole="button"
            accessibilityLabel={provider === "kakao" ? "카카오 로그인" : "Google로 로그인"}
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
          accessibilityLabel={label + (visible ? " 숨기기" : " 보기")}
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
  const styles = useStyles();
  const { colors } = useAppearance();
  return (
    <View style={styles.intro}>
      <View style={styles.cloud}>
        <Ionicons name="cloud-upload-outline" size={29} color={colors.accent} />
      </View>
      <View style={styles.introCopy}>
        <Text style={styles.introTitle}>휴대폰을 바꿔도 그대로</Text>
        <Text style={styles.introText}>계정을 연결하면 별점과 감상, 찜을 다른 기기에서도 이어 볼 수 있어요.</Text>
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
  const styles = useStyles();
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.fill}>
        <ScrollView contentContainerStyle={styles.body}>
          <LoginHeader onClose={onClose} canClose />
          <Text style={styles.title} accessibilityRole="header">{titles.backup}</Text>
          <BackupIntro />
          {loading ? <ActivityIndicator color="#ff4b21" accessibilityLabel="계정 연결 준비 중" /> : (
            <>
              <Text accessibilityRole="alert" style={styles.hint}>{message}</Text>
              <Button disabled={false} onPress={onRetry}>다시 연결하기</Button>
              {onRecover && <Button disabled={false} tone="light" onPress={onRecover}>인증 파일 복구 옵션</Button>}
            </>
          )}
          <Button disabled={false} tone="text" onPress={onClose}>나중에 할게요</Button>
          <ServiceInfo />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

export function LoginSheet({ account, deviceArchive, guestId, onClose, onResumeMerge }: LoginProps) {
  const styles = useStyles();
  const { colors } = useAppearance();
  const [cooldown, setCooldown] = useState<ReturnType<typeof createSignupCooldown>>();
  const [resent, setResent] = useState(false);
  const firstScreen = guestId ? "link" : "backup";
  const [screen, setScreen] = useState<Screen>({ type: firstScreen });
  const [agreements, setAgreements] = useState(emptyAgreements);
  const [email, setEmail] = useState("");
  const [nickname, setNickname] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<AbortController | null>(null);
  const isLink = screen.type === "link";
  const isSignup = screen.type === "signup";
  // 이 기기에만 기록한 사용자는 첫 화면에서 바로 기존 이메일 로그인 폼을 사용한다.
  // 익명 계정은 Google 신규 연결과 기존 회원 로그인을 계속 구분한다.
  const isLogin = screen.type === "login" || screen.type === "backup";
  const canClose = !busy && screen.type !== "pending";
  const resendAtMs = screen.type === "verify" && cooldown?.email === screen.challenge.email.toLowerCase()
    ? cooldown.availableAtMs : 0;
  const isBackup = isLink || (isLogin && !guestId);
  const showSocial = isBackup || (isLogin && Boolean(guestId));
  const showEmail = isLogin || isSignup || screen.type === "recover";

  useEffect(() => () => pending.current?.abort(), []);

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
      if (failureCode(reason) === "merge_pending") show({ type: "pending" });
      else setError(authMessage(reason));
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  async function finish(member: Session, signal: AbortSignal, accepted?: Agreements) {
    if (signal.aborted) return;
    const status = await prepareMembership(account.origin, member, signal, accepted);
    if (signal.aborted) return;
    if (status === "consent") {
      show({ type: "consent", member });
      return;
    }
    await connectApprovedMember(member, signal);
  }

  async function connectApprovedMember(member: Session, signal: AbortSignal) {
    if (signal.aborted) return;
    if (guestId) {
      show({ type: "merge", member });
      return;
    }
    const device = await deviceArchive.read();
    if (signal.aborted) return;
    if (hasDeviceRecords(device)) {
      const summary = `관람 기록 ${device.archive.logs.length}건과 찜 ${device.archive.watchlist.length}편`;
      show({ type: "merge", member, deviceRevision: device.revision, summary });
      return;
    }
    await connectDevice(member, device.revision);
    onClose();
  }

  function connectApple() {
    void run(async signal => {
      const member = await signInWithApple(account, nativeApple, signal);
      if (member) await finish(member, signal);
    });
  }

  function social(provider: SocialProvider) {
    void run(async signal => {
      const linkId = isLink && provider === "google" ? guestId : undefined;
      const member = await account.signInWithProvider(
        provider, createAuthState(), request => authorize(account, request, signal), linkId,
      );
      if (linkId) onClose();
      else await finish(member, signal);
    });
  }

  function submitEmail() {
    void run(async signal => {
      if (screen.type === "password") {
        validatePassword(password, repeat);
        const { error } = await screen.client.updateUser({ password });
        if (error) throw error;
        show({ type: "login" });
        return;
      }
      const address = email.trim();
      validateEmail(address);
      const client = account.createCandidate();
      const state = createAuthState();
      const redirectTo = account.origin + "/auth/callback#app_state=" + state;
      const challenge = { client, email: address, state };
      if (screen.type === "recover") {
        const { error } = await client.resetPasswordForEmail(address, { redirectTo });
        if (error) throw error;
        setCooldown(createSignupCooldown(address));
        show({ type: "verify", challenge: { ...challenge, purpose: "recovery" } });
        return;
      }
      if (isSignup) {
        if (!hasAllAgreements(agreements)) throw authFailure("CONSENT_REQUIRED");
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
        show({ type: "password", client: challenge.client });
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
      setError("숫자 6자리만 입력해 주세요.");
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
    if (screen.type !== "merge" || guestId || screen.deviceRevision === undefined) return;
    void run(async () => {
      // 백업 동의를 미루면 이 기기의 원본은 그대로 두고 회원 세션만 연결한다.
      await account.acceptSession(screen.member);
      onClose();
    });
  }

  function merge() {
    if (screen.type !== "merge") return;
    void run(async () => {
      if (guestId) {
        await account.acceptSession(screen.member, guestId);
      } else if (screen.deviceRevision !== undefined) {
        await connectDevice(screen.member, screen.deviceRevision);
      } else {
        throw authFailure("account_changed");
      }
      onClose();
    });
  }

  return (
    <Modal visible animationType="slide" onRequestClose={() => { if (canClose) onClose(); }}>
      <SafeAreaView style={styles.fill}>
        <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : "height"}>
          <ScrollView key={screen.type} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
            <LoginHeader collage={isLogin || isLink} onClose={onClose} canClose={canClose} signup={isSignup} />
            {isLogin || isSignup
              ? <LoginTitle />
              : <Text style={styles.title} accessibilityRole="header">{titles[screen.type]}</Text>}
            {isLink && (
              <>
                <BackupIntro />
                <Text style={styles.hint}>
                  처음 쓰는 Google 계정은 바로 연결돼요. 이미 사용한 계정은 ‘기존 계정 연결’을 선택해 주세요.
                </Text>
                <Button disabled={busy} onPress={() => show({ type: "login" })}>기존 계정 연결</Button>
              </>
            )}
            {screen.type === "consent" && (
              <PendingAccount
                member={screen.member}
                origin={account.origin}
                onExit={onClose}
                busy={busy}
                setBusy={setBusy}
                onAccept={value => void run(async signal => {
                  await saveAgreements(account.origin, screen.member, value);
                  await connectApprovedMember(screen.member, signal);
                })}
              />
            )}
            {screen.type === "merge" && (
              <>
                <Text style={styles.introTitle}>
                  {screen.member.user.email || screen.member.user.user_metadata?.name || "인증한 계정"}
                </Text>
                <Text style={styles.hint}>
                  {screen.summary ?? "관람 기록과 찜"}을 기존 기록에 더해요. 별점과 감상은 이 계정의 공개 설정에 따라 친구나 다른 사람에게 보일 수 있어요.
                </Text>
                <Button disabled={busy} onPress={merge}>기록 합치고 백업하기</Button>
                {guestId ? (
                  <Button disabled={busy} tone="text" onPress={onClose}>나중에 할게요</Button>
                ) : (
                  <Button disabled={busy} tone="text" onPress={signInWithoutUploading}>백업은 나중에 하고 로그인</Button>
                )}
              </>
            )}
            {screen.type === "pending" && (
              <>
                <Text style={styles.hint}>서버에서 이미 기록을 옮겼을 수 있어요. 승인한 계정으로 결과를 다시 확인할게요. 연결이 끊겨도 다음 실행 때 같은 요청을 이어갑니다.</Text>
                <Button disabled={busy} onPress={onResumeMerge}>같은 계정으로 이전 확인</Button>
              </>
            )}
            {showEmail && (
              <>
                {isSignup && (
                  <View>
                    <Text style={styles.fieldLabel}>닉네임</Text>
                    <TextInput style={styles.input} value={nickname} onChangeText={setNickname}
                      accessibilityLabel="닉네임" placeholder="사용할 닉네임" placeholderTextColor={colors.muted}
                      maxLength={30} editable={!busy} />
                  </View>
                )}
                <View>
                  <Text style={styles.fieldLabel}>이메일</Text>
                  <TextInput style={styles.input} value={email} onChangeText={setEmail} accessibilityLabel="이메일"
                    placeholder="you@example.com" placeholderTextColor={colors.muted} autoComplete="email" autoCorrect={false}
                    keyboardType="email-address" autoCapitalize="none" editable={!busy} />
                  {isSignup && <Text style={styles.fieldHint}>인증번호를 받을 이메일 주소를 입력해 주세요.</Text>}
                </View>
              </>
            )}
            {(isSignup || isLogin || screen.type === "password") && (
              <PasswordField key={screen.type} label="비밀번호" value={password} onChange={setPassword} busy={busy} login={isLogin} />
            )}
            {(isSignup || screen.type === "password") && (
              <>
                <Text style={styles.fieldHint}>8자 이상으로 입력해 주세요.</Text>
                <PasswordField label="비밀번호 확인" value={repeat} onChange={setRepeat} busy={busy} />
              </>
            )}
            {isSignup && (
              <SignupAgreements value={agreements} onChange={setAgreements} disabled={busy} />
            )}
            {(showEmail || screen.type === "password") && (
              <Button disabled={busy || (isSignup && !hasAllAgreements(agreements))} onPress={submitEmail}>
                {isLogin ? "로그인" : titles[screen.type]}
              </Button>
            )}
            {screen.type === "verify" && (
              <>
                <Text style={styles.hint}>
                  {screen.challenge.email}로 온 {screen.challenge.purpose === "signup" ? "인증번호 6자리" : "인증번호"}를 입력해 주세요.
                  {screen.challenge.purpose === "recovery" && " 메일에 확인 링크가 있다면 이 화면을 열어 둔 채 눌러 주세요."}
                </Text>
                {resent && <Text accessibilityLiveRegion="polite" style={styles.hint}>다시 보냈어요. 최근 메일을 확인해 주세요.</Text>}
                <TextInput accessibilityLabel="인증번호" autoComplete="one-time-code" keyboardType="number-pad"
                  value={otp} onChangeText={input => changeCode(screen.challenge, input)} editable={!busy}
                  style={styles.input} placeholder="인증번호" placeholderTextColor={colors.muted} />
                <Button disabled={busy || !otp.trim()} onPress={() => verify(screen.challenge, otp)}>인증번호 확인</Button>
                <ResendButton key={resendAtMs} availableAtMs={resendAtMs} disabled={busy} onPress={() => resend(screen.challenge)} />
              </>
            )}
            {busy && <ActivityIndicator color="#ff4b21" />}
            {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
            {isLogin && (
              <View style={styles.row}>
                <Button disabled={busy} tone="text" onPress={() => show({ type: "signup" })}>
                  처음이신가요?　<Text style={styles.underline}>회원가입</Text>
                </Button>
                <Button disabled={busy} tone="text" onPress={() => show({ type: "recover" })}>비밀번호 재설정</Button>
              </View>
            )}
            {showSocial && (
              <>
                <SocialButtons busy={busy} onSignIn={social} />
                <AppleSignInButton disabled={busy} onPress={connectApple} />
                <Text style={styles.loginNote}>첫 소셜 로그인 시 가입 절차가 시작돼요.</Text>
              </>
            )}
            {isBackup && (
              <>
                {!isLink && (
                  <>
                    <BackupIntro />
                    <Text style={styles.hint}>연결 전에는 이 기기에만 기록이 남아요. 앱을 삭제하기 전에 백업해 주세요.</Text>
                  </>
                )}
                <Button disabled={busy} tone="text" onPress={onClose}>나중에 할게요</Button>
                <ServiceInfo />
              </>
            )}
            {!isBackup && screen.type !== "merge" && screen.type !== "pending" && screen.type !== "consent" && (
              <Button disabled={busy} tone="text" onPress={() => show({ type: isLogin ? firstScreen : "login" })}>
                {isLogin ? "백업으로 돌아가기" : "로그인으로 돌아가기"}
              </Button>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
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

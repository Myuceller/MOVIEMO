import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator, KeyboardAvoidingView, Linking, Modal, Platform,
  Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { Session } from "@supabase/supabase-js";
import Ionicons from "@expo/vector-icons/Ionicons";
import { createSignupCooldown, getResendSeconds, normalizeSignupCode, signupCodeLength } from "@moviemo/domain/signup-code";
import { createThemedStyles, useAppearance } from "../appearance";
import { hasDeviceRecords, type LocalArchive } from "../archive/device-archive";
import type { Account, SocialProvider } from "./account";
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
  tone?: "light" | "kakao" | "dark" | "text";
}) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, styles[tone], (disabled || pressed) && styles.dim]}
    >
      <Text style={[styles.label, tone === "dark" && styles.white, tone === "kakao" && styles.kakaoLabel]}>{children}</Text>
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
          <View style={styles.header}>
            <Text style={styles.brand}>무비모</Text>
            <Button tone="text" disabled={false} onPress={onClose}>닫기</Button>
          </View>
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
  const isLogin = screen.type === "login";
  const canClose = !busy && screen.type !== "pending";
  const resendAtMs = screen.type === "verify" && cooldown?.email === screen.challenge.email.toLowerCase()
    ? cooldown.availableAtMs : 0;
  const isBackup = screen.type === "backup" || isLink;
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
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
            <View style={styles.header}>
              <Text style={styles.brand}>무비모</Text>
              {screen.type !== "pending" && <Button tone="text" disabled={busy} onPress={onClose}>닫기</Button>}
            </View>
            <Text style={styles.title} accessibilityRole="header">{titles[screen.type]}</Text>
            {isBackup && (
              <>
                <BackupIntro />
                <Text style={styles.hint}>
                  {isLink
                    ? "처음 쓰는 Google 계정은 바로 연결돼요. 이미 사용한 계정은 ‘기존 계정 연결’을 선택해 주세요."
                    : "연결 전에는 이 기기에만 기록이 남아요. 앱을 삭제하기 전에 백업해 주세요."}
                </Text>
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
            {showSocial && (
              <>
                {process.env.EXPO_PUBLIC_APPLE_SIGN_IN === "true" && (
                  <Button disabled={busy} onPress={() => social("apple")}>Apple로 로그인</Button>
                )}
                <Button tone="light" disabled={busy} onPress={() => social("google")}>
                  Google 계정 연결
                </Button>
                <Button tone="kakao" disabled={busy} onPress={() => social("kakao")}>
                  카카오 계정 연결
                </Button>
                {isBackup && (
                  <>
                    <Button disabled={busy} onPress={() => show({ type: "login" })}>
                      {isLink ? "기존 계정 연결" : "이메일 계정 연결"}
                    </Button>
                    <Button disabled={busy} tone="text" onPress={onClose}>나중에 할게요</Button>
                  </>
                )}
              </>
            )}
            {isBackup && <ServiceInfo />}
            {showEmail && (
              <>
                {showSocial && <Text style={styles.divider}>또는 이메일로</Text>}
                {isSignup && (
                  <TextInput style={styles.input} value={nickname} onChangeText={setNickname}
                    accessibilityLabel="닉네임" placeholder="닉네임" placeholderTextColor={colors.muted} maxLength={30} editable={!busy} />
                )}
                <TextInput style={styles.input} value={email} onChangeText={setEmail} accessibilityLabel="이메일"
                  placeholder="이메일" placeholderTextColor={colors.muted} autoComplete="email" autoCorrect={false}
                  keyboardType="email-address" autoCapitalize="none" editable={!busy} />
              </>
            )}
            {(isSignup || isLogin || screen.type === "password") && (
              <TextInput style={styles.input} value={password} onChangeText={setPassword} secureTextEntry
                accessibilityLabel="비밀번호" placeholder={isLogin ? "비밀번호" : "비밀번호 · 8자 이상"}
                placeholderTextColor={colors.muted} autoComplete={isLogin ? "current-password" : "new-password"} editable={!busy} />
            )}
            {(isSignup || screen.type === "password") && (
              <TextInput style={styles.input} value={repeat} onChangeText={setRepeat} secureTextEntry
                accessibilityLabel="비밀번호 확인" placeholder="비밀번호 확인" placeholderTextColor={colors.muted} editable={!busy} />
            )}
            {isSignup && (
              <SignupAgreements value={agreements} onChange={setAgreements} disabled={busy} />
            )}
            {(showEmail || screen.type === "password") && (
              <Button disabled={busy || (isSignup && !hasAllAgreements(agreements))} onPress={submitEmail}>{isLogin ? "이메일로 연결하기" : titles[screen.type]}</Button>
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
                <Button disabled={busy} tone="text" onPress={() => show({ type: "signup" })}>회원가입</Button>
                <Button disabled={busy} tone="text" onPress={() => show({ type: "recover" })}>비밀번호 찾기</Button>
              </View>
            )}
            {!isBackup && screen.type !== "merge" && screen.type !== "pending" && screen.type !== "consent" && (
              <Button disabled={busy} tone="text" onPress={() => show({ type: isLogin ? firstScreen : "login" })}>
                {isLogin ? "백업으로 돌아가기" : "계정 연결로 돌아가기"}
              </Button>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  body: { paddingHorizontal: 24, paddingBottom: 36, gap: 12, width: "100%", maxWidth: 500, alignSelf: "center" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginVertical: 14 },
  row: { flexDirection: "row", justifyContent: "center", flexWrap: "wrap" },
  brand: { fontWeight: "900", color: "#ff4b21", fontSize: 24 },
  title: { fontSize: 29, fontWeight: "800", letterSpacing: -1, color: colors.text, marginBottom: 10 },
  intro: {
    flexDirection: "row", alignItems: "center", gap: 14, padding: 18,
    borderRadius: 20, backgroundColor: colors.tint, marginBottom: 6,
  },
  cloud: {
    width: 48, height: 48, alignItems: "center", justifyContent: "center",
    backgroundColor: colors.card, borderRadius: 24,
  },
  introCopy: { flex: 1 },
  introTitle: { fontSize: 17, color: colors.text, fontWeight: "800" },
  introText: { fontSize: 14, lineHeight: 21, color: colors.secondary, marginTop: 6 },
  hint: { fontSize: 15, lineHeight: 23, color: colors.secondary, marginBottom: 12 },
  button: { minHeight: 50, borderRadius: 16, justifyContent: "center", alignItems: "center", paddingHorizontal: 15 },
  dark: { backgroundColor: colors.action },
  light: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  kakaoLabel: { color: "#161616" },
  kakao: { backgroundColor: "#fee500" },
  text: { backgroundColor: "transparent" },
  dim: { opacity: 0.55 },
  white: { color: colors.onAction },
  label: { fontWeight: "700", fontSize: 16, color: colors.text },
  divider: { textAlign: "center", fontSize: 14, color: colors.muted, marginVertical: 7 },
  input: { paddingHorizontal: 16, minHeight: 52, fontSize: 16, backgroundColor: colors.card, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 15 },
  error: { color: colors.error, fontSize: 15, lineHeight: 22 },
}));

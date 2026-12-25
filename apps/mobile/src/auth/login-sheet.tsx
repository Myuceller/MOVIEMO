import { createThemedStyles, useAppearance } from "../appearance";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator, KeyboardAvoidingView, Linking, Modal, Platform,
  Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { Session } from "@supabase/supabase-js";
import Ionicons from "@expo/vector-icons/Ionicons";
import { createSignupCooldown, getResendSeconds, normalizeSignupCode, signupCodeLength } from "@moviemo/domain/signup-code";
import { isCurrentSignupConsent, type SignupConsent } from "@moviemo/domain/signup-policy";
import { hasDeviceRecords, type LocalArchive } from "../archive/device-archive";
import type { Account } from "./account";
import { authorize, createAuthState } from "./browser";
import { completeSignup, requireBackupMember, requiresConsent } from "./consent";
import { emptySignupConsent, SignupAgreements } from "./signup-agreements";
import { WithdrawalSheet } from "./withdrawal-sheet";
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
  resumeTargetId?: string;
  pendingSignup?: Session;
  onWithdrawLinked: (member: Session) => void;
  onClose: () => void;
  onResumeMerge: () => void;
}

type Screen =
  | { type: "backup" | "link" | "login" | "signup" | "recover" }
  | { type: "verify"; challenge: EmailChallenge }
  | { type: "password"; client: EmailClient }
  | { type: "consent"; member: Session; installed: boolean }
  | { type: "merge"; member: Session; deviceRevision?: number; summary?: string }
  | { type: "pending" };

const titles: Record<Screen["type"], string> = {
  backup: "기록 백업",
  link: "기록 백업",
  login: "기존 계정 연결",
  signup: "이메일로 가입하기",
  verify: "메일을 확인해 주세요",
  recover: "비밀번호 재설정",
  password: "새 비밀번호",
  consent: "가입을 마쳐 주세요",
  merge: "이 계정에 백업할까요?",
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
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

export function LoginSheet({
  account, deviceArchive, guestId, resumeTargetId, pendingSignup, onWithdrawLinked, onClose, onResumeMerge,
}: LoginProps) {
  const styles = useStyles();
  const { colors } = useAppearance();
  const firstScreen = resumeTargetId ? "login" : guestId ? "link" : "backup";
  const [screen, setScreen] = useState<Screen>(pendingSignup
    ? { type: "consent", member: pendingSignup, installed: true }
    : { type: firstScreen });
  const [consent, setConsent] = useState(emptySignupConsent);
  const [cooldown, setCooldown] = useState<ReturnType<typeof createSignupCooldown>>();
  const [withdrawing, setWithdrawing] = useState(false);
  const [resent, setResent] = useState(false);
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
  const canClose = !busy && screen.type !== "pending" && !withdrawing;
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
    setConsent(emptySignupConsent());
    setError("");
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

  function cancel() {
    if (!canClose) return;
    if (screen.type !== "consent" || !screen.installed) {
      onClose();
      return;
    }
    void run(async () => {
      const { data, error } = await account.auth.getSession();
      if (error || data.session?.user.id !== screen.member.user.id) throw authFailure("account_changed");
      const result = await account.auth.signOut({ scope: "local" });
      if (result.error) throw result.error;
      onClose();
    });
  }

  function checkTransferTarget(member: Session) {
    if (resumeTargetId && member.user.id !== resumeTargetId) {
      show({ type: "login" });
      throw authFailure("merge_conflict");
    }
  }

  async function finish(member: Session, signal: AbortSignal, approved?: SignupConsent, installed = false) {
    if (signal.aborted) return;
    checkTransferTarget(member);
    if (requiresConsent(member)) {
      show({ type: "consent", member, installed });
      if (!approved) return;
      setConsent(approved);
      member = await completeSignup(account, member, approved, installed);
    }
    if (installed) onClose();
    else await offerBackup(member, signal);
  }

  async function offerBackup(member: Session, signal: AbortSignal) {
    requireBackupMember(member);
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

  function social(provider: "google" | "kakao") {
    void run(async signal => {
      const linkId = isLink && provider === "google" ? guestId : undefined;
      const member = await account.signInWithProvider(
        provider, createAuthState(), request => authorize(account, request, signal), linkId,
      );
      await finish(member, signal, undefined, Boolean(linkId));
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
      const approved = isSignup ? consent : undefined;
      if (screen.type === "recover") {
        const { error } = await client.resetPasswordForEmail(address, { redirectTo });
        if (error) throw error;
        setCooldown(createSignupCooldown(address));
        show({ type: "verify", challenge: { ...challenge, purpose: "recovery" } });
        return;
      }
      if (isSignup) {
        validatePassword(password, repeat);
        if (!isCurrentSignupConsent(approved)) throw authFailure("CONSENT_REQUIRED");
        await requireNickname(account.origin, nickname);
      }
      const result = isSignup
        ? await client.signUp({
          email: address, password,
          options: { data: { display_name: nickname.trim() }, emailRedirectTo: redirectTo },
        })
        : await client.signInWithPassword({ email: address, password });
      if (result.error && result.error.code !== "email_not_confirmed") throw result.error;
      if (result.data.session) {
        const sameEmail = result.data.session.user.email?.toLowerCase() === address.toLowerCase();
        await finish(result.data.session, signal, sameEmail ? approved : undefined);
        return;
      }
      if (isSignup) setCooldown(createSignupCooldown(address));
      show({ type: "verify", challenge: { ...challenge, purpose: "signup", consent: approved } });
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
        checkTransferTarget(member);
        show({ type: "password", client: challenge.client });
        return;
      }
      const sameEmail = member.user.email?.toLowerCase() === challenge.email.toLowerCase();
      await finish(member, signal, sameEmail ? challenge.consent : undefined);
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
    requireBackupMember(member);
    const target = { project: account.project, userId: member.user.id, accessToken: member.access_token };
    return deviceArchive.connect(target, approvedRevision, async () => {
      await account.acceptSession(member);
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
      if (resumeTargetId) onResumeMerge();
      else onClose();
    });
  }

  return (
    <Modal visible animationType="slide" onRequestClose={cancel}>
      <SafeAreaView style={styles.fill}>
        <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : "height"}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
            <View style={styles.header}>
              <Text style={styles.brand}>무비모</Text>
              {screen.type !== "pending" && <Button tone="text" disabled={busy} onPress={cancel}>닫기</Button>}
            </View>
            <Text style={styles.title} accessibilityRole="header">{titles[screen.type]}</Text>
            {resumeTargetId && isLogin && (
              <Text style={styles.hint}>
                이전을 시작한 계정으로 다시 인증해 주세요. 기록을 안전하게 옮길 때까지 새 기록 저장은 잠시 멈춰요.
                계정 ID 끝 6자리 · {resumeTargetId.slice(-6)}
              </Text>
            )}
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
            {screen.type === "merge" && (
              <>
                <Text style={styles.introTitle}>
                  {screen.member.user.email || screen.member.user.user_metadata?.name || "인증한 계정"}
                </Text>
                <Text style={styles.hint}>
                  {screen.summary ?? "관람 기록과 찜"}을 기존 기록에 더해요. 별점과 감상은 이 계정의 공개 설정에 따라 친구나 다른 사람에게 보일 수 있어요.
                </Text>
                <Button disabled={busy} onPress={merge}>기록 합치고 백업하기</Button>
                <Button disabled={busy} tone="text" onPress={onClose}>나중에 할게요</Button>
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
            {screen.type === "consent" && (
              <Text style={styles.hint}>
                {screen.member.user.email || "인증한 계정"}의 가입을 마친 뒤 기록을 백업할 수 있어요.
                {screen.installed && " 닫으면 로그아웃돼요. 같은 계정으로 다시 연결할 수 있어요."}
              </Text>
            )}
            {(isSignup || screen.type === "consent") && (
              <SignupAgreements value={consent} onChange={setConsent} disabled={busy} />
            )}
            {screen.type === "consent" && (
              <>
                <Button disabled={busy || !isCurrentSignupConsent(consent)}
                  onPress={() => void run(signal => finish(screen.member, signal, consent, screen.installed))}>
                  동의하고 가입 마치기
                </Button>
                {!resumeTargetId && (
                  <Button tone="text" disabled={busy}
                    onPress={() => screen.installed ? onWithdrawLinked(screen.member) : setWithdrawing(true)}>
                    가입을 마치지 않고 회원 탈퇴
                  </Button>
                )}
              </>
            )}
            {(showEmail || screen.type === "password") && (
              <Button disabled={busy || (isSignup && !isCurrentSignupConsent(consent))} onPress={submitEmail}>{isLogin ? "이메일로 연결하기" : titles[screen.type]}</Button>
            )}
            {screen.type === "verify" && (
              <>
                <Text style={styles.hint}>
                  {screen.challenge.email}로 온 {screen.challenge.purpose === "signup" ? "인증번호 6자리" : "인증번호"}를 입력해 주세요.
                  {screen.challenge.purpose === "recovery" && " 메일에 확인 링크가 있다면 이 화면을 열어 둔 채 눌러 주세요."}
                </Text>
                {resent && <Text accessibilityLiveRegion="polite" style={styles.hint}>다시 보냈어요. 가장 최근 메일을 확인해 주세요.</Text>}
                <TextInput accessibilityLabel="인증번호" autoComplete="one-time-code" keyboardType="number-pad"
                  value={otp} onChangeText={input => changeCode(screen.challenge, input)} editable={!busy}
                  style={styles.input} placeholder="인증번호" placeholderTextColor={colors.muted} />
                <Button disabled={busy || !otp.trim()} onPress={() => verify(screen.challenge, otp)}>인증번호 확인</Button>
                <ResendButton key={resendAtMs} availableAtMs={resendAtMs} disabled={busy}
                  onPress={() => resend(screen.challenge)} />
              </>
            )}
            {busy && <ActivityIndicator color="#ff4b21" />}
            {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
            {isLogin && (
              <View style={styles.row}>
                {!resumeTargetId && <Button disabled={busy} tone="text" onPress={() => show({ type: "signup" })}>회원가입</Button>}
                <Button disabled={busy} tone="text" onPress={() => show({ type: "recover" })}>비밀번호 찾기</Button>
              </View>
            )}
            {!(resumeTargetId && isLogin) && !isBackup && screen.type !== "merge" && screen.type !== "pending" && screen.type !== "consent" && (
              <Button disabled={busy} tone="text" onPress={() => show({ type: isLogin ? firstScreen : "login" })}>
                {isLogin ? "백업으로 돌아가기" : "계정 연결로 돌아가기"}
              </Button>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
        {withdrawing && screen.type === "consent" && (
          <WithdrawalSheet account={account} member={screen.member} installed={screen.installed}
            onClose={deleted => {
              setWithdrawing(false);
              if (deleted) onClose();
            }} />
        )}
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
  introText: { fontSize: 14, lineHeight: 21, color: colors.muted, marginTop: 6 },
  hint: { fontSize: 15, lineHeight: 23, color: colors.muted, marginBottom: 12 },
  button: { minHeight: 50, borderRadius: 16, justifyContent: "center", alignItems: "center", paddingHorizontal: 15 },
  dark: { backgroundColor: colors.action },
  light: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  kakao: { backgroundColor: "#fee500" },
  kakaoLabel: { color: "#161616" },
  text: { backgroundColor: "transparent" },
  dim: { opacity: 0.55 },
  white: { color: "#fff" },
  label: { fontWeight: "700", fontSize: 16, color: colors.text },
  divider: { textAlign: "center", fontSize: 14, color: colors.muted, marginVertical: 7 },
  input: { paddingHorizontal: 16, minHeight: 52, fontSize: 16, backgroundColor: colors.card, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 15 },
  error: { color: colors.error, fontSize: 15, lineHeight: 22 },
}));

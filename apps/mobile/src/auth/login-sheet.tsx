import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator, KeyboardAvoidingView, Linking, Modal, Platform,
  Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { Session } from "@supabase/supabase-js";
import type { Account } from "./account";
import { authorize, createAuthState } from "./browser";
import { authFailure } from "./config";
import {
  confirmEmailLink, requireNickname, validateEmail, validatePassword,
  type EmailChallenge, type EmailClient,
} from "./email";
import { authMessage } from "./messages";
import { failureCode } from "./recovery";

interface LoginProps {
  account: Account;
  guestId?: string;
  onClose: () => void;
  onResumeMerge: () => void;
}

type Screen =
  | { type: "link" | "login" | "signup" | "recover" }
  | { type: "verify"; challenge: EmailChallenge }
  | { type: "password"; client: EmailClient }
  | { type: "merge"; member: Session }
  | { type: "pending" };

const titles: Record<Screen["type"], string> = {
  link: "기록을 계정에 연결해요",
  login: "로그인",
  signup: "이메일로 가입하기",
  verify: "메일을 확인해 주세요",
  recover: "비밀번호 재설정",
  password: "새 비밀번호",
  merge: "기록을 합칠까요?",
  pending: "기록 이전 확인이 필요해요",
};

function Button({ children, onPress, disabled, tone = "dark" }: {
  children: ReactNode;
  onPress: () => void;
  disabled: boolean;
  tone?: "light" | "kakao" | "dark" | "text";
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, styles[tone], (disabled || pressed) && styles.dim]}
    >
      <Text style={[styles.label, tone === "dark" && styles.white]}>{children}</Text>
    </Pressable>
  );
}

export function LoginSheet({ account, guestId, onClose, onResumeMerge }: LoginProps) {
  const [screen, setScreen] = useState<Screen>({ type: guestId ? "link" : "login" });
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
  const showSocial = isLogin || isLink || isSignup;
  const showEmail = isLogin || isSignup || screen.type === "recover";

  useEffect(() => () => pending.current?.abort(), []);

  function show(next: Screen) {
    setPassword("");
    setRepeat("");
    setOtp("");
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

  async function finish(member: Session, signal: AbortSignal) {
    if (signal.aborted) return;
    if (guestId) {
      show({ type: "merge", member });
      return;
    }
    await account.acceptSession(member);
    onClose();
  }

  function social(provider: "google" | "kakao") {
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
      if (result.data.session) await finish(result.data.session, signal);
      else show({ type: "verify", challenge: { ...challenge, purpose: "signup" } });
    });
  }

  function verify(challenge: EmailChallenge, link?: string) {
    void run(async signal => {
      let member: Session | null;
      if (link) {
        member = await confirmEmailLink(challenge, link);
      } else {
        const { data, error } = await challenge.client.verifyOtp({
          email: challenge.email, type: challenge.purpose, token: otp.trim(),
        });
        if (error) throw error;
        member = data.session;
      }
      if (!member) return;
      if (challenge.purpose === "recovery") show({ type: "password", client: challenge.client });
      else await finish(member, signal);
    });
  }

  useEffect(() => {
    if (screen.type !== "verify") return;
    const listener = Linking.addEventListener("url", ({ url }) => verify(screen.challenge, url));
    return () => listener.remove();
  });

  function resend(challenge: EmailChallenge) {
    void run(async () => {
      const state = createAuthState();
      const redirectTo = account.origin + "/auth/callback#app_state=" + state;
      const { client, email, purpose } = challenge;
      const result = purpose === "signup"
        ? await client.resend({ type: "signup", email, options: { emailRedirectTo: redirectTo } })
        : await client.resetPasswordForEmail(email, { redirectTo });
      if (result.error) throw result.error;
      show({ type: "verify", challenge: { ...challenge, state } });
    });
  }

  function merge(member: Session) {
    void run(async () => {
      if (!guestId) throw authFailure("account_changed");
      await account.acceptSession(member, guestId);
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
            {isLink && <Text style={styles.hint}>처음 사용하는 Google 계정은 바로 연결돼요. 카카오나 기존 계정은 합치기를 승인하면 게스트 기록이 옮겨져요.</Text>}
            {screen.type === "merge" && (
              <>
                <Text style={styles.hint}>{screen.member.user.email || screen.member.user.user_metadata?.name || "인증한 계정"}에 게스트의 관람 기록과 찜을 옮겨요. 합친 기록에는 그 계정의 공개 범위가 적용돼요.</Text>
                <Button disabled={busy} onPress={() => merge(screen.member)}>기록 합치고 로그인</Button>
                <Button disabled={busy} tone="text" onPress={onClose}>게스트로 계속하기</Button>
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
                  {isLink ? "Google 계정 연동" : "Google로 계속하기"}
                </Button>
                <Button tone="kakao" disabled={busy} onPress={() => social("kakao")}>
                  {isLink ? "카카오 계정 연동" : "카카오로 계속하기"}
                </Button>
                {isLink && <Button disabled={busy} onPress={() => show({ type: "login" })}>기존 계정으로 로그인</Button>}
              </>
            )}
            {showEmail && (
              <>
                {showSocial && <Text style={styles.divider}>또는 이메일로</Text>}
                {isSignup && (
                  <TextInput style={styles.input} value={nickname} onChangeText={setNickname}
                    accessibilityLabel="닉네임" placeholder="닉네임" placeholderTextColor="#727272" maxLength={30} editable={!busy} />
                )}
                <TextInput style={styles.input} value={email} onChangeText={setEmail} accessibilityLabel="이메일"
                  placeholder="이메일" placeholderTextColor="#727272" autoComplete="email" autoCorrect={false}
                  keyboardType="email-address" autoCapitalize="none" editable={!busy} />
              </>
            )}
            {(isSignup || isLogin || screen.type === "password") && (
              <TextInput style={styles.input} value={password} onChangeText={setPassword} secureTextEntry
                accessibilityLabel="비밀번호" placeholder={isLogin ? "비밀번호" : "비밀번호 · 8자 이상"}
                placeholderTextColor="#727272" autoComplete={isLogin ? "current-password" : "new-password"} editable={!busy} />
            )}
            {(isSignup || screen.type === "password") && (
              <TextInput style={styles.input} value={repeat} onChangeText={setRepeat} secureTextEntry
                accessibilityLabel="비밀번호 확인" placeholder="비밀번호 확인" placeholderTextColor="#727272" editable={!busy} />
            )}
            {(showEmail || screen.type === "password") && (
              <Button disabled={busy} onPress={submitEmail}>{titles[screen.type]}</Button>
            )}
            {screen.type === "verify" && (
              <>
                <Text style={styles.hint}>{screen.challenge.email}로 온 인증번호를 입력하거나 이 화면을 열어 둔 채 메일의 확인 링크를 눌러 주세요.</Text>
                <TextInput accessibilityLabel="인증번호" autoComplete="one-time-code" keyboardType="number-pad"
                  value={otp} onChangeText={setOtp} editable={!busy} style={styles.input} placeholder="인증번호" placeholderTextColor="#727272" />
                <Button disabled={busy || !otp.trim()} onPress={() => verify(screen.challenge)}>인증번호 확인</Button>
                <Button disabled={busy} tone="text" onPress={() => resend(screen.challenge)}>메일 다시 받기</Button>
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
            {!isLogin && !isLink && screen.type !== "merge" && screen.type !== "pending" && (
              <Button disabled={busy} tone="text" onPress={() => show({ type: "login" })}>로그인으로 돌아가기</Button>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: "#fafafa" },
  body: { paddingHorizontal: 24, paddingBottom: 36, gap: 12, width: "100%", maxWidth: 500, alignSelf: "center" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginVertical: 14 },
  row: { flexDirection: "row", justifyContent: "center", flexWrap: "wrap" },
  brand: { fontWeight: "900", color: "#ff4b21", fontSize: 24 },
  title: { fontSize: 29, fontWeight: "800", letterSpacing: -1, color: "#161616", marginBottom: 10 },
  hint: { fontSize: 15, lineHeight: 23, color: "#555", marginBottom: 12 },
  button: { minHeight: 50, borderRadius: 16, justifyContent: "center", alignItems: "center", paddingHorizontal: 15 },
  dark: { backgroundColor: "#161616" },
  light: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#ddd" },
  kakao: { backgroundColor: "#fee500" },
  text: { backgroundColor: "transparent" },
  dim: { opacity: 0.55 },
  white: { color: "#fff" },
  label: { fontWeight: "700", fontSize: 16, color: "#161616" },
  divider: { textAlign: "center", fontSize: 14, color: "#707070", marginVertical: 7 },
  input: { paddingHorizontal: 16, minHeight: 52, fontSize: 16, backgroundColor: "#fff", color: "#161616", borderWidth: 1, borderColor: "#ddd", borderRadius: 15 },
  error: { color: "#b33314", fontSize: 15, lineHeight: 22 },
});

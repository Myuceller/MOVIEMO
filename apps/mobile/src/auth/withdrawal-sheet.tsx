import { createThemedStyles, useAppearance } from "../appearance";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView,
  StyleSheet, Text, TextInput, View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { Session } from "@supabase/supabase-js";
import { deletionConfirmation, type AccountDeletionResult } from "@moviemo/api-client/account-deletion";
import { PolicyReader } from "../settings/policy-reader";
import { authorize, createAuthState } from "./browser";
import { authMessage } from "./messages";
import { requireMatchingMember, withdrawMember, type WithdrawalTarget } from "./withdrawal";

interface WithdrawalProps extends WithdrawalTarget {
  onClose: (deleted: boolean) => void;
}

function resultMessage(result: AccountDeletionResult) {
  switch (result.status) {
    case "deleted":
      return "회원 탈퇴가 완료됐어요.";
    case "cleanup_pending":
      return "계정이 삭제됐어요. 운영자가 나머지 기록과 사진을 정리할 때까지 공개 링크가 열릴 수 있어요.";
    case "account_changed":
      return "계정이 바뀌어 탈퇴를 중단했어요. 화면을 닫고 계정을 다시 확인해 주세요.";
    case "uncertain":
      return "탈퇴 결과를 확인하지 못했어요. 다시 신청하기 전에 계정 문의로 처리 상태를 확인해 주세요.";
    case "in_progress":
      return "이미 탈퇴를 처리하고 있어요. 처리가 늦어지면 계정 문의를 이용해 주세요.";
    case "reauthenticate":
      return "로그인 후 15분 안에만 탈퇴할 수 있어요. 같은 계정으로 다시 인증하고 탈퇴를 확인해 주세요.";
    case "failed":
      return result.message;
  }
}

function Action({ label, onPress, disabled, danger }: {
  label: string;
  onPress: () => void;
  disabled: boolean;
  danger?: boolean;
}) {
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
      style={[styles.action, danger && styles.danger, disabled && styles.dim]}>
      <Text style={[styles.actionText, danger && styles.white]}>{label}</Text>
    </Pressable>
  );
}

function WithdrawalGuide() {
  const styles = useStyles();
  return (
    <View style={styles.guide}>
      <Text style={styles.heading}>삭제하면 복구할 수 없어요</Text>
      <Text style={styles.copy}>계정, 프로필과 사진, 관람 기록, 리뷰, 찜, 리스트, 티어표, 공유 링크를 삭제해요. 웹에서 기록을 백업하고 리스트와 티어표는 따로 보관해 주세요.</Text>
      <Text style={styles.copy}>카카오 연결은 자동 해제돼요. Google 연결은 Google 계정에서 관리해 주세요. 두 서비스의 계정은 유지돼요.</Text>
      <Text style={styles.copy}>방장은 먼저 가입한 활성 멤버에게 넘어가고, 넘겨받을 사람이 없으면 그룹이 닫혀요. 유지되는 그룹의 다른 멤버 기록과 투표 제목·후보는 남아요.</Text>
      <Text style={styles.copy}>기기에 저장한 다이어리와 사진, 백업 파일은 직접 지워 주세요. 접속 기록과 통계는 개인정보 처리방침에 안내한 기간 동안 남을 수 있어요.</Text>
    </View>
  );
}

export function WithdrawalSheet({ account, member, installed, onClose }: WithdrawalProps) {
  const styles = useStyles();
  const { colors } = useAppearance();
  const [result, setResult] = useState<AccountDeletionResult>();
  const [confirmation, setConfirmation] = useState("");
  const [password, setPassword] = useState("");
  const [reauthenticated, setReauthenticated] = useState<Session>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [document, setDocument] = useState<"support" | "privacy">();
  const pending = useRef<AbortController | null>(null);
  const canConfirm = !result || result.status === "failed";
  const deleted = result?.status === "deleted" || result?.status === "cleanup_pending";
  const user = member.user;
  const providers = new Set([
    ...(Array.isArray(user.app_metadata.providers) ? user.app_metadata.providers : []),
    ...(user.identities ?? []).map(identity => identity.provider),
    user.app_metadata.provider,
  ]);

  useEffect(() => () => pending.current?.abort(), []);

  function close() {
    if (!pending.current) onClose(deleted);
  }

  async function submit() {
    if (pending.current || !canConfirm || confirmation !== deletionConfirmation) return;
    pending.current = new AbortController();
    setBusy(true);
    setError("");
    try {
      setResult(await withdrawMember({ account, member, installed }, confirmation, reauthenticated));
    } catch {
      setResult({ status: "uncertain" });
    } finally {
      pending.current = null;
      setConfirmation("");
      setBusy(false);
    }
  }

  async function reauthenticate(provider: "google" | "kakao" | "email") {
    if (pending.current || result?.status !== "reauthenticate") return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError("");
    try {
      let session: Session | null;
      if (provider === "email") {
        if (!user.email || !password) return;
        const response = await account.createCandidate().signInWithPassword({ email: user.email, password });
        if (response.error) throw response.error;
        session = response.data.session;
      } else {
        session = await account.signInWithProvider(provider, createAuthState(),
          request => authorize(account, request, controller.signal));
      }
      setReauthenticated(requireMatchingMember(session, user.id));
      setResult(undefined);
      setConfirmation("");
    } catch (reason) {
      setError(authMessage(reason));
    } finally {
      pending.current = null;
      setPassword("");
      setBusy(false);
    }
  }

  return (
    <Modal visible animationType="slide" onRequestClose={close}>
      <SafeAreaView style={styles.fill}>
        <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : "height"}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
            <View style={styles.header}>
              <Text style={styles.title} accessibilityRole="header">회원 탈퇴</Text>
              <Action label="닫기" onPress={close} disabled={busy} />
            </View>
            <Text style={styles.heading}>{user.email || ("소셜 계정 · ID 끝 6자리 " + user.id.slice(-6))}</Text>
            {result && <Text accessibilityRole="alert" style={styles.notice}>{resultMessage(result)}</Text>}
            {deleted && result.signOutFailed && (
              <Text style={styles.copy}>이 기기에서 로그아웃하지 못했어요. 설정에서 로그아웃해 주세요.</Text>
            )}
            {canConfirm && (
              <>
                <WithdrawalGuide />
                <Text style={styles.copy}>계속하려면 ‘{deletionConfirmation}’를 띄어쓰기까지 똑같이 입력해 주세요.</Text>
                <TextInput style={styles.input} value={confirmation} onChangeText={setConfirmation} editable={!busy}
                  accessibilityLabel="탈퇴 확인 문구" autoCorrect={false} autoComplete="off" />
                <Action danger label="계정과 기록 영구 삭제" onPress={submit}
                  disabled={busy || confirmation !== deletionConfirmation} />
              </>
            )}
            {result?.status === "reauthenticate" && (
              <>
                {providers.has("google") && (
                  <Action label="Google로 다시 인증" disabled={busy} onPress={() => reauthenticate("google")} />
                )}
                {providers.has("kakao") && (
                  <Action label="카카오로 다시 인증" disabled={busy} onPress={() => reauthenticate("kakao")} />
                )}
                {providers.has("email") && user.email && (
                  <>
                    <TextInput secureTextEntry style={styles.input} editable={!busy} autoComplete="current-password"
                      placeholder="비밀번호" placeholderTextColor={colors.muted} accessibilityLabel="비밀번호"
                      value={password} onChangeText={setPassword} />
                    <Action label="비밀번호로 다시 인증" disabled={busy || !password} onPress={() => reauthenticate("email")} />
                  </>
                )}
              </>
            )}
            {busy && <ActivityIndicator color={colors.accent} />}
            {!!error && <Text accessibilityRole="alert" style={styles.notice}>{error}</Text>}
            <Action label={canConfirm ? "취소하고 돌아가기" : "돌아가기"} disabled={busy} onPress={close} />
            <Action label="개인정보 처리방침" disabled={busy} onPress={() => setDocument("privacy")} />
            <Action label="계정 문의" disabled={busy} onPress={() => setDocument("support")} />
          </ScrollView>
        </KeyboardAvoidingView>
        {document && <PolicyReader document={document} onClose={() => setDocument(undefined)} />}
      </SafeAreaView>
    </Modal>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  body: { width: "100%", alignSelf: "center", maxWidth: 520, padding: 22, gap: 14 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { fontSize: 27, fontWeight: "800", color: colors.text },
  guide: { backgroundColor: colors.card, padding: 17, gap: 13, borderRadius: 18 },
  heading: { fontSize: 17, color: colors.text, fontWeight: "800" },
  copy: { fontSize: 15, lineHeight: 23, color: colors.muted },
  notice: { color: colors.error, fontSize: 16, lineHeight: 24, fontWeight: "600" },
  action: { backgroundColor: colors.card, borderRadius: 15, paddingHorizontal: 17, minHeight: 48, alignItems: "center", justifyContent: "center" },
  actionText: { color: colors.text, fontWeight: "700", fontSize: 16 },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 14, backgroundColor: colors.card, minHeight: 50, color: colors.text, paddingHorizontal: 14, fontSize: 16 },
  danger: { backgroundColor: "#ae3018" },
  white: { color: "#fff" },
  dim: { opacity: 0.55 },
}));

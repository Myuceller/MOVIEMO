import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useState, type ReactNode } from "react";
import { Image, Modal, Pressable, View } from "react-native";
import { Text, TextInput } from "../typography";
import { SafeAreaView } from "react-native-safe-area-context";
import type { Session } from "@supabase/supabase-js";
import Ionicons from "@expo/vector-icons/Ionicons";
import { PolicyReader, type DocumentName } from "../settings/policy-reader";
import { ApiError } from "../native-api";
import { Action, confirmAction, Loading, Page, useSocialStyles } from "../social/ui";
import { authMessage } from "./messages";
import { getAppleUserId } from "./apple-credential-state";
import { isAppleSignInEnabled, nativeApple } from "./apple-native";
import { requestAppleUnlinkCode } from "./apple-sign-in";
import { failureCode } from "./recovery";
import {
  checkMembership, emptyAgreements, hasAllAgreements, saveAgreements,
  withdrawMember, withdrawalPhrase, guestDeletionPhrase, type Agreements,
} from "./membership";
import { AlertHost, showAlert } from "../app-alert";

// 웹에서 사용하는 공식 SVG를 네이티브 Image가 지원하는 PNG 형식으로 변환했다.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro 정적 이미지 자산
const tmdbLogo = require("../../assets/tmdb-alt-short-blue.png");

const pages = {
  terms: defineMessage("이용약관"),
  privacy: defineMessage("개인정보 처리방침"),
  support: defineMessage("문의·신고"),
};

function ServiceLink({ document }: { document: DocumentName }) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const [reading, setReading] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        style={{ minHeight: 44, maxWidth: "100%", justifyContent: "center" }}
        onPress={() => setReading(true)}
      >
        <Text style={styles.accent}>{t("{label} 보기", { label: t(pages[document]) })}</Text>
      </Pressable>
      {reading && <PolicyReader document={document} onClose={() => setReading(false)} />}
    </>
  );
}

export function ServiceInfo() {
  const { t } = useI18n();
  const styles = useSocialStyles();
  return (
    <View style={styles.card}>
      <Text style={styles.label}>{t("무비모 이용 안내")}</Text>
      <View style={styles.wrap}>
        <ServiceLink document="terms" />
        <ServiceLink document="privacy" />
        <ServiceLink document="support" />
      </View>
      <Image source={tmdbLogo} accessibilityLabel="TMDB" resizeMode="contain" style={{ width: 136, height: 18 }} />
      <Text style={styles.caption}>{t("영화 정보와 포스터 제공 · TMDB")}</Text>
      <Text style={styles.caption}>This product uses the TMDB API but is not endorsed or certified by TMDB.</Text>
    </View>
  );
}

const checkboxes = [
  { key: "ageConfirmed", label: defineMessage("만 14세 이상입니다") },
  { key: "termsAccepted", label: defineMessage("이용약관에 동의합니다"), document: "terms" },
  { key: "privacyAcknowledged", label: defineMessage("개인정보 처리방침을 확인했습니다"), document: "privacy" },
] as const;

export function SignupAgreements({ value, onChange, disabled }: {
  value: Agreements;
  onChange: (value: Agreements) => void;
  disabled: boolean;
}) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  return (
    <View style={styles.card}>
      <Text style={styles.label}>{t("회원가입 필수 확인")}</Text>
      {checkboxes.map(item => (
        <View style={styles.stack} key={item.key}>
          {"document" in item && <ServiceLink document={item.document} />}
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: value[item.key], disabled }}
            style={[styles.row, { minHeight: 44 }]}
            disabled={disabled}
            onPress={() => onChange({ ...value, [item.key]: !value[item.key] })}
          >
            <Ionicons name={value[item.key] ? "checkbox" : "square-outline"} size={24} color={styles.accent.color} />
            <Text style={[styles.note, styles.grow]}>{t(item.label)}</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

interface MemberProps {
  origin: string;
  member: Session;
  onExit: () => void;
  onWithdrawn?: (userId: string) => Promise<void>;
}

export function Withdrawal({ origin, member, onExit, onWithdrawn, disabled, onBusyChange, onCancel }: MemberProps & {
  disabled?: boolean;
  onBusyChange?: (value: boolean) => void;
  onCancel?: () => void;
}) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const [expanded, setExpanded] = useState(Boolean(onCancel));
  const [confirmation, setConfirmation] = useState("");
  const guest = member.user.is_anonymous === true;
  const phrase = guest ? t(guestDeletionPhrase) : t(withdrawalPhrase);
  const [busy, setBusy] = useState(false);
  const appleUserId = getAppleUserId(member.user);
  const appleInstructions = t("iPhone 설정 → Apple 계정 → Apple로 로그인 → 무비모에서 연결을 직접 삭제할 수 있어요.");

  function confirmWithdrawal() {
    const warning = t("이 계정과 영화 기록을 영구 삭제할까요?");
    if (!appleUserId || !isAppleSignInEnabled()) {
      confirmAction(phrase, warning, () => withdraw());
      return;
    }
    showAlert(t("회원 탈퇴"), warning + "\n\n" + appleInstructions, [
      { text: t("Apple 연결 해제 후 탈퇴"), onPress: () => void withdraw(appleUserId), style: "destructive" },
      { text: t("무비모만 탈퇴"), onPress: () => void withdraw(), style: "destructive" },
      { text: t("취소"), style: "cancel" },
    ]);
  }

  async function withdraw(unlinkAppleId?: string) {
    setBusy(true);
    onBusyChange?.(true);
    try {
      const requestCode = unlinkAppleId ? () => requestAppleUnlinkCode(nativeApple, unlinkAppleId) : undefined;
      const status = await withdrawMember(origin, member, confirmation, requestCode);
      if (status === "cancelled") return;
      onExit();
      // 서버가 확인한 탈퇴와 기기 로그인 정리 실패를 구분한다.
      void onWithdrawn?.(member.user.id).catch(() => {
        showAlert(t("로그아웃하지 못했어요"), t("잠금과 저장 공간을 확인한 뒤 앱을 다시 열어 주세요."));
      });
      const message = status === "cleanup_pending"
        ? t("계정을 삭제했어요. 남은 데이터는 정리 중이에요. 진행 상황은 계정 문의에서 확인할 수 있어요.")
        : t("무비모 계정을 삭제했어요. 기기에 따로 보관한 기록과 백업은 직접 관리해 주세요.");
      showAlert(phrase, appleUserId && !unlinkAppleId ? message + "\n\n" + appleInstructions : message);
    } catch (error) {
      if (failureCode(error).startsWith("apple_")) {
        showAlert(t("탈퇴를 중단했어요"), authMessage(error));
      } else if (!guest && error instanceof ApiError && (error.code === "REAUTHENTICATION_REQUIRED" || error.status === 401)) {
        showAlert(t("본인 확인이 필요해요"), t("로그아웃하고 같은 계정으로 다시 로그인한 뒤 탈퇴해 주세요."), [
          { text: t("취소"), style: "cancel" },
          { text: t("계정 연결 종료"), onPress: onExit },
        ]);
      } else {
        showAlert(t("탈퇴 결과 확인"), error instanceof ApiError
          ? error.message : t("결과를 확인할 수 없어요. 다시 요청하기 전에 계정 문의에서 처리 상태를 확인해 주세요."));
      }
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  }

  if (!expanded) return <Action label={t("회원 탈퇴")} disabled={disabled} onPress={() => setExpanded(true)} />;
  return (
    <View style={styles.card}>
      <Text style={styles.title}>{phrase}</Text>
      <Text style={styles.label}>{member.user.email || member.user.id}</Text>
      <Text style={styles.note}>
        {guest ? t("게스트 프로필과 사진, 기록, 리스트, 티어표, 북마크와 칭호를 영구 삭제해요. 복구할 수 없어요. 기기에 따로 보관한 기록은 남아요.") : t("계정, 프로필 사진, 기록, 찜, 리스트와 티어표를 지우면 복구할 수 없어요. 카카오를 연결했다면 탈퇴하면서 연결을 해제해요. Google 연결은 Google 계정에서 관리해 주세요. 방장인 그룹은 다른 멤버에게 넘어가거나 닫혀요. 기기에 따로 보관한 기록과 백업은 남아요.")}</Text>
      {appleUserId && <Text style={styles.note}>{isAppleSignInEnabled()
        ? t("Apple 연결도 해제하려면 탈퇴할 때 같은 Apple 계정으로 한 번 더 인증해 주세요.")
        : appleInstructions}</Text>}
      <View style={styles.wrap}>
        <ServiceLink document="support" />
      </View>
      <Text style={styles.note}>{t("탈퇴하려면 ‘{phrase}’를 입력해 주세요.", { phrase })}</Text>
      <TextInput
        accessibilityLabel={t("회원 탈퇴 확인 문구")} value={confirmation} onChangeText={setConfirmation}
        style={styles.field} autoCorrect={false} editable={!busy && !disabled}
      />
      <Action
        label={busy ? t("탈퇴 처리 중") : t("계정과 기록 영구 삭제")}
        disabled={busy || disabled || !phrase || confirmation !== phrase}
        onPress={confirmWithdrawal}
      />
      <Action label={t("취소")} disabled={busy} onPress={() => { setConfirmation(""); setExpanded(false); onCancel?.(); }} />
    </View>
  );
}

export function WithdrawalSheet({ origin, member, onExit, onClose }: MemberProps & { onClose: () => void }) {
  const styles = useSocialStyles();
  const [busy, setBusy] = useState(false);
  return (
    <Modal visible animationType="slide" onRequestClose={() => { if (!busy) onClose(); }}>
      <SafeAreaView style={styles.page}>
        <Page>
          <Withdrawal origin={origin} member={member} onExit={onExit} onCancel={onClose} onBusyChange={setBusy} />
        </Page>
      </SafeAreaView>
      <AlertHost />
    </Modal>
  );
}

export function PendingAccount({ origin, member, onExit, onWithdrawn, onAccept, busy, setBusy }: MemberProps & {
  onAccept: (value: Agreements) => void;
  busy: boolean;
  setBusy: (value: boolean) => void;
}) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const [agreements, setAgreements] = useState(emptyAgreements);

  return (
    <>
      <Text style={styles.note}>
        {t("{account}으로 가입을 마치려면 필수 항목을 확인해 주세요.", {
          account: member.user.email || t("인증한 계정"),
        })}
      </Text>
      <SignupAgreements value={agreements} onChange={setAgreements} disabled={busy} />
      <Action label={t("가입 완료")} primary disabled={busy || !hasAllAgreements(agreements)} onPress={() => onAccept(agreements)} />
      <Action label={t("가입하지 않고 나가기")} disabled={busy} onPress={onExit} />
      <Withdrawal
        origin={origin} member={member} onExit={onExit} onWithdrawn={onWithdrawn}
        disabled={busy} onBusyChange={setBusy}
      />
      <ServiceInfo />
    </>
  );
}

export function MembershipBoundary({ origin, member, onExit, children }: MemberProps & { children: ReactNode }) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const [status, setStatus] = useState<"checking" | "consent" | "ready" | "error">("checking");
  const [busy, setBusy] = useState(false);

  async function accept(agreements: Agreements) {
    setBusy(true);
    try {
      await saveAgreements(origin, member, agreements);
      setStatus("ready");
    } catch (error) {
      showAlert(t("동의 내역을 저장하지 못했어요"), authMessage(error));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (status !== "checking") return;
    let active = true;
    void checkMembership(origin, member).then(
      result => { if (active) setStatus(result); },
      () => { if (active) setStatus("error"); },
    );
    return () => { active = false; };
  }, [origin, member, status]);

  if (status === "ready") return children;
  return (
    <SafeAreaView style={styles.page}>
      <Page>
        {status === "checking" && <Loading />}
        {status === "error" && (
          <>
            <Text accessibilityRole="alert" style={styles.note}>{t("계정 상태를 확인할 수 없어요. 연결 상태를 확인해 주세요.")}</Text>
            <Action label={t("다시 확인")} onPress={() => setStatus("checking")} />
            <Action label={t("로그아웃")} onPress={onExit} />
            <ServiceInfo />
          </>
        )}
        {status === "consent" && (
          <PendingAccount
            origin={origin} member={member} onExit={onExit}
            busy={busy} setBusy={setBusy} onAccept={accept}
          />
        )}
      </Page>
    </SafeAreaView>
  );
}

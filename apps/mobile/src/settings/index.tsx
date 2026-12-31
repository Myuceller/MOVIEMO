import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { useState, type ComponentProps } from "react";
import { Image, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "../typography";
import { FeedbackButton } from "../press-feedback";
import Ionicons from "@expo/vector-icons/Ionicons";
import { SafeAreaView } from "react-native-safe-area-context";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { appearanceModes, type AppearanceMode } from "@moviemo/domain/appearance";
import { createThemedStyles, useAppearance } from "../appearance";
import { useAuth } from "../auth";
import { loginMethods } from "../auth/login-methods";
import { AccountBoundary, SettingsProfile, SettingsSafety } from "../social";
import { useArchive } from "../archive";
import type { AppRoutes } from "../navigation";
import { LanguagePicker } from "../language";
import { RegionPicker } from "../region-picker";
import { useGuide } from "../onboarding";
import { shareArchive } from "./archive-export";
import { PolicyReader, type DocumentName } from "./policy-reader";
import { showAlert } from "../app-alert";

// eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro 정적 이미지
const tmdbLogo = require("../../assets/tmdb-alt-short-blue.png");

const modeNames: Record<AppearanceMode, string> = {
  system: defineMessage("시스템"),
  light: defineMessage("라이트"),
  dark: defineMessage("다크"),
};

type RowProps = {
  icon: ComponentProps<typeof Ionicons>["name"];
  label: string;
  onPress: () => void;
  disabled?: boolean;
  destructive?: boolean;
};

function Row({ icon, label, onPress, disabled, destructive }: RowProps) {
  const styles = useStyles();
  const { colors } = useAppearance();
  const color = destructive ? colors.error : colors.text;
  return (
    <FeedbackButton accessibilityRole="button" onPress={onPress} disabled={disabled}
      style={({ pressed }) => [styles.row, (pressed || disabled) && styles.dim]}>
      <Ionicons name={icon} color={color} size={21} />
      <Text style={[styles.label, { color }]}>{label}</Text>
      <Ionicons name="chevron-forward" size={16} color={colors.muted} />
    </FeedbackButton>
  );
}

export function SettingsScreen({ navigation }: NativeStackScreenProps<AppRoutes, "Settings">) {
  const { t } = useI18n();
  const styles = useStyles();
  const { mode, setMode } = useAppearance();
  const { session, openLogin, openPasswordReset, openWithdrawal, signOut, loading } = useAuth();
  const { archive, origin, ready, saving, loading: refreshing, error } = useArchive("full");
  const [exporting, setExporting] = useState(false);
  const { openGuide } = useGuide();
  const [reading, setReading] = useState<DocumentName>();
  const isGuest = session?.user.is_anonymous === true;
  const isMember = Boolean(session && !isGuest);
  const methods = isMember && session ? loginMethods(session.user, t) : undefined;

  function confirmSignOut() {
    const message = t("회원 기록은 그대로 남아요. 이 기기에 유효한 게스트 인증 정보가 있으면 원래 게스트로 돌아와요.");
    showAlert(t("이 기기에서 로그아웃할까요?"), message, [
      { text: t("취소"), style: "cancel" },
      { text: t("로그아웃"), onPress: () => void signOut() },
    ]);
  }

  async function exportRecords() {
    setExporting(true);
    try {
      await shareArchive(session?.user.id ?? "device", archive);
    } catch {
      showAlert(t("기록을 내보내지 못했어요"), t("저장 공간과 파일 공유 설정을 확인해 주세요."));
    } finally {
      setExporting(false);
    }
  }

  function confirmExport() {
    showAlert(t("기록을 파일로 내보낼까요?"),
      t("관람일, 별점, 비공개 감상과 찜 목록이 암호화되지 않은 JSON 파일에 담겨요. 웹 다이어리와 사진은 포함되지 않아요. 저장 위치를 확인해 주세요."),
      [
        { text: t("취소"), style: "cancel" },
        { text: t("저장 위치 선택"), onPress: () => void exportRecords() },
      ]);
  }

  return (
    <SafeAreaView edges={["bottom", "left", "right"]} style={styles.page}>
      <AccountBoundary origin={origin} onMovie={id => navigation.push("Movie", { id })}
        onOpenList={id => navigation.push("Lists", { kind: "lists", id })}
        onOpenTier={id => navigation.push("Lists", { kind: "tier-lists", id })}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
          {session && <SettingsProfile />}
          <Text style={styles.heading}>{t("언어")}</Text>
          <LanguagePicker />
          <RegionPicker />
          <Text style={styles.heading}>{t("화면 모드")}</Text>
          <View style={styles.modes} accessibilityRole="radiogroup">
            {appearanceModes.map(option => (
              <FeedbackButton key={option} accessibilityRole="radio" accessibilityState={{ checked: mode === option }}
                style={[styles.mode, mode === option && styles.active]} onPress={() => setMode(option)}>
                <Text style={[styles.modeText, mode === option && styles.selected]}>{t(modeNames[option])}</Text>
              </FeedbackButton>
            ))}
          </View>
          <Text style={styles.heading}>{t("계정과 기록")}</Text>
          <View style={styles.section}>
            {session && methods && (
              <>
                <View style={styles.account}>
                  <Text style={styles.address} selectable>{session.user.email || t("연결된 이메일 없음")}</Text>
                  {methods.names.length > 0 && <Text style={styles.hint}>{t("{methods} 로그인", { methods: methods.names.join(" · ") })}</Text>}
                  <Text style={styles.hint}>{t("관람 기록과 찜은 이 계정에 자동으로 저장돼요. 다른 기기에서도 같은 계정으로 이어서 볼 수 있어요.")}</Text>
                </View>
                {methods.recoveryEmail && <Row icon="key-outline" label={t("비밀번호 재설정")} onPress={openPasswordReset}
                  disabled={saving || loading} />}
              </>
            )}
            {!isMember && (
              <Row
                icon="cloud-upload-outline"
                label={isGuest ? t("계정 연결") : t("계정 연결과 기록 백업")}
                disabled={saving || loading}
                onPress={openLogin}
              />
            )}
            <Row icon="download-outline" label={exporting ? t("내보내는 중…") : t("기록 파일 내보내기")}
              disabled={!ready || loading || saving || refreshing || exporting || Boolean(error)} onPress={confirmExport} />
            <Row icon="library-outline" label={t("내 컬렉션")} onPress={() => navigation.popTo("Home", { tab: "collection" })} />
          </View>
          {isGuest && (
            <Text style={styles.hint}>
              {t("게스트 기록과 친구, 그룹은 서버에 저장돼요. 웹이나 다른 기기에서도 이어서 쓰려면 앱을 삭제하거나 기기를 바꾸기 전에 여기서 새로 가입해 주세요.")}
            </Text>
          )}
          {!session && <Text style={styles.hint}>{t("계정을 연결하면 기기를 바꿔도 기록을 불러올 수 있어요.")}</Text>}
          {session && <SettingsSafety />}
          <Text style={styles.heading}>{t("도움말과 정책")}</Text>
          <View style={styles.section}>
            <Row icon="help-circle-outline" label={t("무비모 사용법 보기")} onPress={() => {
              openGuide();
              navigation.popTo("Home", { tab: "collection" });
            }} />
            <Row icon="mail-outline" label={t("문의·신고")} onPress={() => setReading("support")} />
            <Row icon="document-text-outline" label={t("서비스 이용약관")} onPress={() => setReading("terms")} />
            <Row icon="shield-checkmark-outline" label={t("개인정보 처리방침")} onPress={() => setReading("privacy")} />
          </View>
          {isGuest && <View style={styles.section}>
            <Row icon="person-remove-outline" label={t("게스트 삭제")} onPress={openWithdrawal}
              disabled={saving || loading || exporting} destructive />
          </View>}
          {isMember && <View style={styles.section}>
            <Row icon="log-out-outline" label={t("이 기기에서 로그아웃")} onPress={confirmSignOut} disabled={saving || loading || exporting} />
            <Row icon="person-remove-outline" label={t("회원 탈퇴")} onPress={openWithdrawal} disabled={saving || loading || exporting} destructive />
          </View>}
          <Image source={tmdbLogo} style={styles.tmdb} resizeMode="contain" accessibilityLabel="TMDB" />
          <Text style={styles.hint}>{t("영화 정보 제공 · TMDB")}{"\n"}This product uses the TMDB API but is not endorsed or certified by TMDB.</Text>
        </ScrollView>
      </AccountBoundary>
      {reading && <PolicyReader document={reading} onClose={() => setReading(undefined)}
        onWithdraw={session && !saving && !loading ? () => {
          setReading(undefined);
          openWithdrawal();
        } : undefined} />}
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  page: { backgroundColor: colors.background, flex: 1 },
  content: { width: "100%", maxWidth: 760, alignSelf: "center", paddingHorizontal: 20, gap: 12, paddingBottom: 32 },
  heading: { fontWeight: "700", fontSize: 14, color: colors.muted, marginTop: 16 },
  section: { backgroundColor: colors.card, borderRadius: 18, paddingHorizontal: 16 },
  account: { paddingVertical: 16, gap: 6 },
  address: { color: colors.text, fontSize: 16, fontWeight: "700" },
  modes: { flexDirection: "row", backgroundColor: colors.subtle, padding: 4, borderRadius: 26 },
  mode: { minHeight: 44, flex: 1, alignItems: "center", justifyContent: "center", borderRadius: 22 },
  modeText: { fontWeight: "600", color: colors.muted },
  active: { backgroundColor: colors.selected, boxShadow: "0 2px 8px #0000001a" },
  selected: { color: colors.text, fontWeight: "700" },
  dim: { opacity: 0.5 },
  row: { flexDirection: "row", minHeight: 56, alignItems: "center", gap: 12 },
  label: { flex: 1, fontWeight: "600", fontSize: 16 },
  tmdb: { width: 110, height: 16, marginTop: 10 },
  hint: { color: colors.muted, fontSize: 13, lineHeight: 20 },
}));

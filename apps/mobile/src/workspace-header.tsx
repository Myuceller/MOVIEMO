import { useI18n } from "@moviemo/i18n/client";
import { useCallback, useState } from "react";
import { ActivityIndicator, AppState, StyleSheet, useWindowDimensions, View } from "react-native";
import { Text } from "./typography";
import { FeedbackButton } from "./press-feedback";
import { useFocusEffect } from "@react-navigation/native";
import Feather from "@expo/vector-icons/Feather";
import type { OwnProfile, SocialSummary } from "@moviemo/types";
import { createThemedStyles, useAppearance } from "./appearance";
import { useArchive } from "./archive/context";
import { useAuth } from "./auth";
import { requestJson } from "./native-api";
import { useGuide } from "./onboarding";
import { socialViewer } from "./social/model";
import { useSocialRefresh } from "./social/requests";
import { Avatar } from "./social/ui";
import { getWorkspaceAccountAction } from "./workspace-account";

interface AccountSummary {
  userId: string;
  revision: number;
  profile?: OwnProfile;
  notifications: number;
}

export function useWorkspaceAccount(origin: string, friendsVisible: boolean) {
  const { session, loading } = useAuth();
  const { revision } = useSocialRefresh();
  const [account, setAccount] = useState<AccountSummary>();
  const { userId, token } = socialViewer(session);

  useFocusEffect(useCallback(() => {
    if (!token || !userId) return;
    const controller = new AbortController();
    const { signal } = controller;
    let updating = false;
    async function updateHeader(viewerId: string, accessToken: string, includeProfile = true) {
      if (updating || signal.aborted) return;
      updating = true;
      const [profile, summary] = await Promise.allSettled([
        includeProfile ? requestJson<OwnProfile>(origin, "/api/profile", accessToken, { signal }) : undefined,
        requestJson<SocialSummary>(origin, "/api/social?tab=summary", accessToken, { signal }),
      ]);
      updating = false;
      if (signal.aborted) return;
      setAccount(previous => {
        const current = previous?.userId === viewerId ? previous : undefined;
        return {
          userId: viewerId,
          revision,
          profile: profile.status === "fulfilled" && profile.value?.id === viewerId ? profile.value : current?.profile,
          notifications: summary.status === "fulfilled"
            ? summary.value.incomingRequests + summary.value.incomingGroupInvitations
            : current?.notifications ?? 0,
        };
      });
    }

    void updateHeader(userId, token);
    const poll = setInterval(() => {
      if (AppState.currentState === "active") void updateHeader(userId, token, false);
    }, friendsVisible ? 15_000 : 30_000);
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") void updateHeader(userId, token);
    });
    return () => {
      controller.abort();
      clearInterval(poll);
      subscription.remove();
    };
  }, [origin, token, userId, revision, friendsVisible]));

  const current = userId && account?.userId === userId && account.revision === revision ? account : undefined;
  const action = getWorkspaceAccountAction({ loading, session });
  return {
    action,
    hasSession: action === "profile",
    profile: current?.profile,
    notifications: current?.notifications ?? 0,
  };
}

export function GuestNotice() {
  const { t } = useI18n();
  const { session, loading, openLogin } = useAuth();
  const { saving } = useArchive();
  const { openGuide } = useGuide();
  const styles = useStyles();
  if (loading || (session && !session.user.is_anonymous)) return null;
  const notice = session
    ? t("게스트 기록은 서버에 저장돼요. 앱 삭제나 기기 변경 전에 계정을 연결해 주세요.")
    : t("지금은 이 기기에만 기록이 남아요. 계정을 연결하면 백업할 수 있어요.");
  return (
    <View style={styles.notice}>
      <Text style={styles.noticeText}>
        {notice}{"  "}
        <Text accessibilityRole="button" disabled={saving} onPress={openLogin} style={styles.more}>{t("계정 연결 ↗")}</Text>
        {"  "}
        <Text accessibilityRole="button" onPress={openGuide} style={styles.more}>{t("무비모 소개 ↗")}</Text>
      </Text>
    </View>
  );
}

export function Brand({ onPress }: { onPress: () => void }) {
  const { t } = useI18n();
  const { width } = useWindowDimensions();
  const styles = useStyles();
  const compact = width <= 400;
  return (
    <FeedbackButton accessibilityRole="button" accessibilityLabel={t("무비모 홈")} style={styles.brand} onPress={onPress}>
      <View style={[styles.mark, compact && styles.smallMark]}>
        <View style={styles.dots}><View style={styles.dot} /><View style={styles.dot} /></View>
        <View style={styles.dots}><View style={styles.dot} /><View style={styles.dot} /></View>
      </View>
      <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.wordmark, compact && styles.smallTitle]}>{t("무비모")}</Text>
    </FeedbackButton>
  );
}

interface HeaderProps {
  account: ReturnType<typeof useWorkspaceAccount>;
  saving: boolean;
  printing: boolean;
  spotlight: boolean;
  onHome: () => void;
  onPrint: () => void;
  onSearch: () => void;
  onProfile: () => void;
}

export function WorkspaceHeader({ account, saving, printing, spotlight, onHome, onPrint, onSearch, onProfile }: HeaderProps) {
  const { t } = useI18n();
  const { openLogin } = useAuth();
  const styles = useStyles();
  const { colors } = useAppearance();
  const { width } = useWindowDimensions();
  const compact = width <= 400;
  const { action, profile, hasSession } = account;
  return (
    <View style={[styles.header, compact && styles.compact, spotlight && styles.spotlight]}>
      <Brand onPress={onHome} />
      <FeedbackButton accessibilityRole="button" accessibilityLabel={t("프린트룸")} accessibilityState={{ selected: printing }}
        style={[styles.circle, spotlight && styles.outline, printing && styles.active]} onPress={onPrint}>
        <Feather name="printer" size={17} color={printing ? colors.onAction : colors.text} />
      </FeedbackButton>
      <FeedbackButton accessibilityRole="button" accessibilityLabel={hasSession ? t("영화, 인물, 유저 검색") : t("영화 검색")}
        style={[styles.circle, spotlight && styles.outline]} onPress={onSearch}>
        <Feather name="search" size={19} color={colors.text} />
      </FeedbackButton>
      {action === "loading" && (
        <ActivityIndicator
          accessibilityLabel={t("불러오는 중")}
          style={styles.avatar}
          color={colors.muted}
        />
      )}
      {action === "profile" && (
        <FeedbackButton accessibilityRole="button" accessibilityLabel={t("내 프로필")} style={styles.avatar} onPress={onProfile}>
          <Avatar uri={profile?.avatarUrl ?? null} name={profile?.displayName ?? t("나의 계정")}
            size={38} titleId={profile?.equippedTitle} />
        </FeedbackButton>
      )}
      {action === "connect" && (
        <FeedbackButton accessibilityRole="button" disabled={saving} onPress={openLogin}
          style={[styles.login, compact && styles.smallLogin, saving && styles.busy]}>
          <Text style={styles.loginText} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.25}>
            {t("계정 연결")}
          </Text>
        </FeedbackButton>
      )}
    </View>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  header: { paddingHorizontal: 20, paddingVertical: 14, gap: 8, alignItems: "center", flexDirection: "row" },
  compact: { paddingHorizontal: 16, gap: 6 },
  spotlight: { backgroundColor: colors.card },
  brand: { flexDirection: "row", alignItems: "center", flexShrink: 1, gap: 8, marginRight: "auto", minHeight: 44 },
  mark: { width: 26, height: 26, borderRadius: 8, backgroundColor: colors.accent, gap: 3, padding: 5 },
  smallMark: { width: 24, height: 24 },
  dots: { flexDirection: "row", flex: 1, gap: 3 },
  dot: { flex: 1, backgroundColor: "#fff", borderRadius: 5 },
  wordmark: { color: colors.text, flexShrink: 1, fontWeight: "900", fontSize: 23, letterSpacing: -0.6 },
  smallTitle: { fontSize: 20 },
  circle: {
    width: 42, height: 42, alignItems: "center", justifyContent: "center", borderRadius: 21,
    backgroundColor: colors.card, boxShadow: "0 2px 8px #0000000f",
  },
  outline: { borderColor: colors.border, borderWidth: StyleSheet.hairlineWidth },
  avatar: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  active: { backgroundColor: colors.action },
  login: { minHeight: 44, borderRadius: 26, paddingHorizontal: 22, backgroundColor: colors.action, justifyContent: "center" },
  smallLogin: { paddingHorizontal: 12, maxWidth: 108 },
  loginText: { fontWeight: "700", fontSize: 15, letterSpacing: -0.2, color: colors.onAction },
  busy: { opacity: 0.5 },
  notice: { paddingVertical: 16, paddingHorizontal: 24, backgroundColor: colors.notice },
  noticeText: { lineHeight: 25, color: colors.noticeText, textAlign: "center", fontSize: 14 },
  more: { textDecorationLine: "underline" },
}));

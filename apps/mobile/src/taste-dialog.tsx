import { useI18n } from "@moviemo/i18n/client";
import Feather from "@expo/vector-icons/Feather";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useState, type ReactNode } from "react";
import { Animated, PanResponder, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { Text } from "./typography";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useEntrance, useTasteDismiss } from "./taste-motion";
import { FeedbackButton } from "./press-feedback";
import { createThemedStyles, useAppearance } from "./appearance";
import { useArchive } from "./archive";
import { LoadNotice, SkeletonBlock } from "./archive/components";
import type { AppRoutes } from "./navigation";
import { Recommendations } from "./recommendations";
import { TasteCard } from "./taste-card";
import { moveTastePage, tastePanelOrigin, tasteSwipeDirection, type TastePageSelection } from "./taste-deck-layout";
import { useTaste } from "./use-taste";

function TastePage({ direction, children }: { direction?: -1 | 1; children: ReactNode }) {
  const entry = useEntrance(200);
  const translateX = entry.interpolate({ inputRange: [0, 1], outputRange: [(direction ?? 0) * 16, 0] });
  return (
    <Animated.View style={{ flex: 1, transform: [{ translateX }] }}>
      <ScrollView>{children}</ScrollView>
    </Animated.View>
  );
}

export function TasteDialog({ navigation, route }: NativeStackScreenProps<AppRoutes, "Taste">) {
  const { t } = useI18n();
  const { colors } = useAppearance();
  const styles = useStyles();
  const { ready, loading, error, refresh } = useArchive("full");
  const { insights, latest } = useTaste();
  const { card } = route.params;
  const [{ insightId, direction }, setPage] = useState<TastePageSelection>({ insightId: route.params.insightId });
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const width = Math.min(window.width - insets.left - insets.right - 28, window.width >= 1000 ? 400 : 360);
  const height = Math.min(760, window.height - insets.top - insets.bottom - 24);
  const x = (window.width + insets.left - insets.right - width) / 2;
  const y = (window.height + insets.top - insets.bottom - height) / 2;
  const origin = tastePanelOrigin(card, { x, y, width, height });
  const entry = useEntrance(260);
  const veil = useEntrance(160);
  const { exit, closing, dismiss } = useTasteDismiss(navigation.goBack, 150);
  const remaining = Animated.subtract(1, exit);
  const from = (start: number, end = 0) => entry.interpolate({ inputRange: [0, 1], outputRange: [start, end] });
  const panelStyle = {
    width, height, left: x, top: y,
    opacity: Animated.multiply(from(0.35, 1), remaining),
    transform: [
      { translateX: from(origin.x) },
      { translateY: Animated.add(from(origin.y), Animated.multiply(exit, 8)) },
      { scale: Animated.subtract(from(origin.scale, 1), Animated.multiply(exit, 0.02)) },
    ],
  };
  const index = insights.findIndex(item => item.id === insightId);
  const insight = insights[index];
  const canStep = ready && index >= 0 && insights.length > 1;

  function step(direction: -1 | 1) {
    if (!canStep || closing.current) return;
    setPage(current => moveTastePage(current, insights, direction));
  }
  const swipe = PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, { dx, dy, numberActiveTouches }) =>
      canStep && numberActiveTouches === 1 && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy),
    onPanResponderRelease: (_, { dx, dy }) => {
      const direction = tasteSwipeDirection(dx, dy);
      if (direction) step(direction);
    },
  });
  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal onAccessibilityEscape={dismiss}>
      <Animated.View style={[styles.backdrop, { opacity: Animated.multiply(veil, remaining) }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} accessible={false} />
      </Animated.View>
      <Animated.View style={[styles.dialog, panelStyle]} {...swipe.panHandlers}>
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">{insightId ? t("나의 취향 분석") : t("오늘은 이 영화 어때요?")}</Text>
          <FeedbackButton style={styles.close} accessibilityRole="button" accessibilityLabel={t("닫기")} onPress={dismiss}>
            <Feather name="x" size={22} color={colors.text} />
          </FeedbackButton>
        </View>
        <TastePage key={insightId} direction={direction}>
          <LoadNotice loading={loading || (!ready && !error)} error={error} refresh={refresh}>
            {!ready ? <View style={{ padding: 20, gap: 16 }}>
              <SkeletonBlock style={{ width: "65%", height: 26 }} />
              <SkeletonBlock style={{ width: "100%", height: 44 }} />
              <SkeletonBlock style={{ width: "100%", height: 145 }} />
            </View> : undefined}
          </LoadNotice>
          {ready && insight && <TasteCard insight={insight} latest={latest} />}
          {ready && insightId && !insight && <Text style={styles.empty}>{t("기록이 바뀌어 이 분석은 더 이상 표시되지 않아요.")}</Text>}
          {ready && !insightId && (
            <Recommendations latest={latest} category="overall"
              onSeeAll={() => navigation.popTo("Home", { tab: "themes" })} />
          )}
        </TastePage>
        {canStep && <View style={styles.pager}>
          <FeedbackButton style={styles.close} accessibilityRole="button" accessibilityLabel={t("이전 카드")} onPress={() => step(-1)}>
            <Feather name="arrow-left" size={20} color={colors.text} />
          </FeedbackButton>
          <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{index + 1} / {insights.length}</Text>
          <FeedbackButton style={styles.close} accessibilityRole="button" accessibilityLabel={t("다음 카드")} onPress={() => step(1)}>
            <Feather name="arrow-right" size={20} color={colors.text} />
          </FeedbackButton>
        </View>}
      </Animated.View>
    </View>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: colors.background + "f2" },
  dialog: { position: "absolute", borderRadius: 32, overflow: "hidden", backgroundColor: colors.card },
  header: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingLeft: 20, padding: 10,
  },
  title: { flex: 1, fontSize: 20, letterSpacing: -0.7, fontWeight: "800", color: colors.text },
  close: { alignItems: "center", justifyContent: "center", width: 44, height: 44 },
  pager: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 16, paddingVertical: 8 },
  empty: { padding: 20, lineHeight: 24, color: colors.secondary },
}));

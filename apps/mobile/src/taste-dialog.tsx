import { useI18n } from "@moviemo/i18n/client";
import Feather from "@expo/vector-icons/Feather";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { createThemedStyles, useAppearance } from "./appearance";
import { useArchive } from "./archive";
import { LoadNotice, SkeletonBlock } from "./archive/components";
import type { AppRoutes } from "./navigation";
import { Recommendations } from "./recommendations";
import { TasteCard } from "./taste-card";
import { adjacentTasteCard, tasteSwipeDirection } from "./taste-deck-layout";
import { useTaste } from "./use-taste";

export function TasteDialog({ navigation, route }: NativeStackScreenProps<AppRoutes, "Taste">) {
  const { t } = useI18n();
  const { colors } = useAppearance();
  const styles = useStyles();
  const { ready, loading, error, refresh } = useArchive("full");
  const { insights, latest } = useTaste();
  const { insightId } = route.params;
  const index = insights.findIndex(item => item.id === insightId);
  const insight = insights[index];
  const canStep = ready && index >= 0 && insights.length > 1;

  function step(direction: -1 | 1) {
    if (!canStep) return;
    const next = adjacentTasteCard(index, direction, insights.length);
    navigation.setParams({ insightId: insights[next].id });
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
    <SafeAreaView style={styles.backdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={navigation.goBack} accessible={false} />
      <View style={styles.dialog} accessibilityViewIsModal onAccessibilityEscape={navigation.goBack} {...swipe.panHandlers}>
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">{insightId ? t("나의 취향 분석") : t("오늘은 이 영화 어때요?")}</Text>
          <Pressable style={styles.close} accessibilityRole="button" accessibilityLabel={t("닫기")} onPress={navigation.goBack}>
            <Feather name="x" size={22} color={colors.text} />
          </Pressable>
        </View>
        <ScrollView key={insightId}>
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
        </ScrollView>
        {canStep && <View style={styles.pager}>
          <Pressable style={styles.close} accessibilityRole="button" accessibilityLabel={t("이전 카드")} onPress={() => step(-1)}>
            <Feather name="arrow-left" size={20} color={colors.text} />
          </Pressable>
          <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{index + 1} / {insights.length}</Text>
          <Pressable style={styles.close} accessibilityRole="button" accessibilityLabel={t("다음 카드")} onPress={() => step(1)}>
            <Feather name="arrow-right" size={20} color={colors.text} />
          </Pressable>
        </View>}
      </View>
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "#11111875", alignItems: "center", justifyContent: "center" },
  dialog: { width: "92%", maxWidth: 580, maxHeight: "90%", borderRadius: 26, overflow: "hidden", backgroundColor: colors.card },
  header: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingLeft: 20, padding: 10,
  },
  title: { flex: 1, fontSize: 20, letterSpacing: -0.7, fontWeight: "800", color: colors.text },
  close: { alignItems: "center", justifyContent: "center", width: 44, height: 44 },
  pager: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 16, paddingVertical: 8 },
  empty: { padding: 20, lineHeight: 24, color: colors.secondary },
}));

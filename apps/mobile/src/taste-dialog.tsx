import { useI18n } from "@moviemo/i18n/client";
import Feather from "@expo/vector-icons/Feather";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { createThemedStyles, useAppearance } from "./appearance";
import { useArchive } from "./archive";
import { LoadNotice } from "./archive/components";
import type { AppRoutes } from "./navigation";
import { Recommendations } from "./recommendations";
import { TasteCard } from "./taste-card";
import { useTaste } from "./use-taste";

export function TasteDialog({ navigation, route }: NativeStackScreenProps<AppRoutes, "Taste">) {
  const { t } = useI18n();
  const { colors } = useAppearance();
  const styles = useStyles();
  const { ready, loading, error, refresh } = useArchive();
  const { insights, latest } = useTaste();
  const { insightId } = route.params;
  const insight = insights.find(item => item.id === insightId);
  return (
    <SafeAreaView style={styles.backdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={navigation.goBack} accessible={false} />
      <View style={styles.dialog} accessibilityViewIsModal onAccessibilityEscape={navigation.goBack}>
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">{insightId ? t("나의 취향 분석") : t("오늘은 이 영화 어때요?")}</Text>
          <Pressable style={styles.close} accessibilityRole="button" accessibilityLabel={t("닫기")} onPress={navigation.goBack}>
            <Feather name="x" size={22} color={colors.text} />
          </Pressable>
        </View>
        <ScrollView>
          <LoadNotice loading={loading} error={error} refresh={refresh} />
          {ready && insight && <TasteCard insight={insight} latest={latest} />}
          {ready && insightId && !insight && <Text style={styles.empty}>{t("기록이 바뀌어 이 분석은 더 이상 표시되지 않아요.")}</Text>}
          {ready && !insightId && (
            <Recommendations latest={latest} category="overall"
              onSeeAll={() => navigation.popTo("Home", { tab: "themes" })} />
          )}
        </ScrollView>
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
  empty: { padding: 20, lineHeight: 24, color: colors.secondary },
}));

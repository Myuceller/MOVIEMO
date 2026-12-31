import { useI18n } from "@moviemo/i18n/client";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { Text } from "./typography";
import { FeedbackButton } from "./press-feedback";
import type { RecommendationCategory } from "@moviemo/domain/movie-recommendation";
import { createThemedStyles } from "./appearance";
import { useArchive } from "./archive";
import { LoadNotice, SkeletonBlock } from "./archive/components";
import { RecommendationPlaceholder, Recommendations } from "./recommendations";
import { useTaste } from "./use-taste";
import { DeviceStorageNotice } from "./workspace-header";
import { GuideTarget, useGuide } from "./onboarding";

export function ThemesScreen({ onSearch }: { onSearch: () => void }) {
  const { t } = useI18n();
  const styles = useStyles();
  const { ready, loading, error, refresh } = useArchive();
  const { latest } = useTaste();
  const [category, selectCategory] = useState<RecommendationCategory>("overall");
  const [overallPage, setOverallPage] = useState(0);

  const { isGuideVisible } = useGuide();
  return (
    <ScrollView contentContainerStyle={styles.page} scrollEnabled={!isGuideVisible}>
      <LoadNotice loading={loading} error={error} refresh={refresh}>
        {!ready ? <View style={{ padding: 18, gap: 16 }}>
          <SkeletonBlock style={{ width: "54%", height: 80 }} />
          <SkeletonBlock style={{ width: "80%", height: 48 }} />
          <RecommendationPlaceholder featured />
          <SkeletonBlock style={{ width: "100%", height: 44 }} />
          <RecommendationPlaceholder />
        </View> : undefined}
      </LoadNotice>
      {ready && latest.length === 0 && (
        <View style={styles.empty}>
          <Text style={styles.title}>{t("오늘은 이 영화\n어때요?")}</Text>
          <Text style={styles.lead}>{t("본 영화를 기록하면 취향에 맞춰 골라드려요.")}</Text>
          <FeedbackButton accessibilityRole="button" onPress={onSearch} style={styles.record}>
            <Text style={styles.label}>{t("첫 영화 기록하기")}</Text>
          </FeedbackButton>
        </View>
      )}
      {ready && latest.length > 0 && (
        <Recommendations
          category={category}
          latest={latest}
          overallPage={overallPage}
          onNextOverall={() => setOverallPage(current => current + 1)}
          onSelect={selectCategory}
          onSearch={onSearch}
        />
      )}
      <DeviceStorageNotice />
      <GuideTarget step="themes" style={localStyles.guideArea} />
    </ScrollView>
  );
}

const localStyles = StyleSheet.create({
  guideArea: { position: "absolute", top: 8, left: 8, right: 8, height: 240 },
});

const useStyles = createThemedStyles(colors => StyleSheet.create({
  page: { paddingBottom: 108 },
  empty: {
    paddingHorizontal: 17, paddingTop: 30, paddingBottom: 77, alignItems: "flex-start",
    backgroundImage: `linear-gradient(180deg, ${colors.card} 45%, ${colors.background} 90%)`,
  },
  title: { color: colors.text, fontSize: 32, lineHeight: 40, letterSpacing: -1.4, fontWeight: "800" },
  lead: { color: colors.secondary, fontSize: 16, lineHeight: 26, marginTop: 12, minHeight: 53, textAlignVertical: "center" },
  record: {
    minHeight: 46, marginTop: 28, paddingHorizontal: 22, borderRadius: 24,
    justifyContent: "center", backgroundColor: colors.action,
  },
  label: { fontSize: 14, fontWeight: "700", color: colors.onAction },
}));

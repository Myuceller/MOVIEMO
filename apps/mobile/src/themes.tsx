import { createThemedStyles } from "./appearance";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { themes } from "@moviemo/domain";
import { summarizeCategories } from "@moviemo/domain/movie-recommendation";
import { useArchive } from "./archive";
import { Chip, LoadNotice } from "./archive/components";
import { Recommendations } from "./recommendations";
import type { Category } from "./recommendation-model";
import { TasteCard } from "./taste-card";
import { useTaste } from "./use-taste";

interface ThemesProps {
  onDetails: (id: string) => void;
  initialInsightId?: string;
}

export function ThemesScreen({ onDetails, initialInsightId }: ThemesProps) {
  const styles = useStyles();
  const { ready, loading, error, refresh } = useArchive();
  const { latest, insights, ratedCount } = useTaste();
  const [category, selectCategory] = useState<Category>("overall");
  const [selected, setSelected] = useState(initialInsightId ?? "");
  const insight = insights.find(item => item.id === selected);
  const summary = useMemo(() => summarizeCategories(latest), [latest]);

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.title}>테마별 취향</Text>
      <LoadNotice loading={loading} error={error} refresh={refresh} />
      <Text style={styles.body}>
        {ratedCount ? "영화 " + ratedCount + "편의 별점을 바탕으로 취향을 살펴봐요." : "별점과 테마 점수를 남기고 내 취향을 알아보세요."}
      </Text>
      <View style={styles.grid}>
        {themes.map((theme, index) => (
          <Pressable key={theme.key} accessibilityRole="button" accessibilityState={{ selected: theme.key === category }} onPress={() => selectCategory(theme.key)}
            style={[styles.tile, { backgroundColor: theme.color }, theme.key === category && styles.activeTile]}>
            <Text style={[styles.movie, styles.tileText]}>{theme.label}　{summary[index].count}편</Text>
            <Text style={[styles.title, styles.tileText]}>{summary[index].average?.toFixed(1) ?? "—"}</Text>
          </Pressable>
        ))}
      </View>
      {!!insights.length && (
        <ScrollView horizontal contentContainerStyle={styles.row} showsHorizontalScrollIndicator={false}>
          {insights.map(item => (
            <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ expanded: item === insight }} onPress={() => setSelected(insight === item ? "" : item.id)}
              style={[styles.card, item === insight && styles.activeCard]}>
              <Text style={styles.body}>{item.label}</Text>
              <Text style={styles.heading}>{item.big} · {item.name}</Text>
              <Text style={styles.body}>{item.rank?.foot || item.sentence}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
      {insight && <TasteCard key={insight.id} insight={insight} latest={latest} />}
      <Text style={styles.heading}>다음에 볼 영화</Text>
      <ScrollView horizontal contentContainerStyle={styles.row} showsHorizontalScrollIndicator={false}>
        <Chip label="종합" selected={category === "overall"} onPress={() => selectCategory("overall")} />
        {themes.map(item => <Chip key={item.key} selected={item.key === category} label={item.label}
          onPress={() => selectCategory(item.key)} />)}
      </ScrollView>
      {ready && <Recommendations key={category} category={category} latest={latest} onDetails={onDetails} />}
    </ScrollView>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  page: { padding: 18, gap: 14, paddingBottom: 48 },
  title: { color: colors.text, fontSize: 28, letterSpacing: -1, fontWeight: "900" },
  heading: { color: colors.text, fontSize: 20, fontWeight: "800" },
  body: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tile: { flexGrow: 1, width: "47%", padding: 14, gap: 12, borderRadius: 18, borderWidth: 2, borderColor: "transparent" },
  tileText: { color: "#171717" },
  activeTile: { borderColor: "#171717" },
  activeCard: { borderColor: colors.accent },
  row: { gap: 8, paddingVertical: 4 },
  card: { gap: 8, width: 234, padding: 16, backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.border },
  movie: { flexShrink: 1, fontSize: 16, fontWeight: "700", color: colors.text },
}));

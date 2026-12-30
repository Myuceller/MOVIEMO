import { formatMonth } from "../language-preference";
import { useI18n } from "@moviemo/i18n/client";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "../typography";
import { createThemedStyles, useAppearance } from "../appearance";
import type { CollectionPageRow } from "./collection-page";
import { Poster, SkeletonBlock } from "./components";
import { useArchive } from "./context";
import { seoulDate } from "./model";

function Rating({ rating }: { rating: number | null }) {
  const { t } = useI18n();
  const styles = useStyles();
  if (rating === null) return <Text style={styles.muted}>{t("미평가")}</Text>;
  return <Text style={styles.rating}>★ {rating.toFixed(1)}</Text>;
}

function ViewingHistory({ item }: { item: CollectionPageRow }) {
  const { t } = useI18n();
  const { openMovie, addViewing } = useArchive();
  const styles = useStyles();
  const { colors } = useAppearance();
  const entries = [...item.entries].sort((left, right) =>
    right.watchedOn.localeCompare(left.watchedOn) || right.createdAt.localeCompare(left.createdAt));
  return (
    <View style={styles.history}>
      {entries.map(entry => (
        <Pressable key={entry.id} accessibilityRole="button" style={styles.historyEntry}
          onPress={() => openMovie(item.movie, entry)}>
          <View style={styles.historyLine}>
            <Text style={styles.date}>{entry.watchedOn ? entry.watchedOn.replaceAll("-", ".") : t("관람일 미정")}</Text>
            <Rating rating={entry.rating} />
            <Text style={styles.view}>{t("보기")}</Text>
          </View>
          {entries.length > 1 && !!entry.review && <Text style={styles.review}>{entry.spoiler ? t("스포일러가 포함된 감상") : entry.review}</Text>}
        </Pressable>
      ))}
      <Pressable accessibilityRole="button" style={styles.rewatch} onPress={() => addViewing(item.movie, seoulDate())}>
        <Ionicons name="add" color={colors.text} size={16} />
        <Text style={styles.view}>{t("재관람 기록")}</Text>
      </Pressable>
    </View>
  );
}

export function CollectionRowsPlaceholder({ grouped }: { grouped: boolean }) {
  const styles = useStyles();
  return (
    <>
      {grouped && (
        <View style={styles.heading}>
          <SkeletonBlock style={{ width: 114, height: 24 }} />
          <SkeletonBlock style={{ width: 32, height: 17 }} />
        </View>
      )}
      {[0, 1, 2].map(index => (
        <View key={index} style={styles.row}>
          <View style={styles.day}>
            <SkeletonBlock style={{ width: 26, height: 24 }} />
            <SkeletonBlock style={{ width: 24, height: 14 }} />
          </View>
          <SkeletonBlock style={[styles.poster, { aspectRatio: 2 / 3 }]} />
          <View style={styles.details}>
            <SkeletonBlock style={{ width: index === 1 ? "55%" : "75%", height: 23 }} />
            <View style={styles.metadata}>
              <SkeletonBlock style={{ width: "62%", height: 18, marginVertical: 12 }} />
            </View>
            <SkeletonBlock style={{ width: "85%", height: 18 }} />
          </View>
        </View>
      ))}
    </>
  );
}

export function CollectionRecord({ item, expanded, onToggle }: {
  item: CollectionPageRow;
  expanded: boolean;
  onToggle: () => void;
}) {
  const { t, locale } = useI18n();
  const { origin, openMovie } = useArchive();
  const { colors } = useAppearance();
  const styles = useStyles();
  const { day, heading, movie, entries, log } = item;
  if (!log) return null;

  return (
    <View>
      {heading && (
        <View style={styles.heading}>
          <Text accessibilityRole="header" style={styles.monthTitle}>{item.month ? formatMonth(item.month, locale, true) : t("관람일 미정")}</Text>
          <Text style={styles.muted}>{t("{count}편", { count: heading.count ?? 0 })}</Text>
        </View>
      )}
      <View style={styles.row}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("{title} 기록 열기", { title: movie.title })}
          style={StyleSheet.absoluteFill} onPress={() => openMovie(movie, log)} />
        <View style={styles.day} pointerEvents="none">
          <Text style={styles.dayNumber}>{day ? day.slice(8) : "—"}</Text>
          <Text style={styles.month}>{day ? formatMonth(item.month, locale, false, "short") : t("미정")}</Text>
        </View>
        <View pointerEvents="none"><Poster movie={movie} origin={origin} style={styles.poster} /></View>
        <View style={styles.details} pointerEvents="box-none">
          <Text style={styles.title} pointerEvents="none">{movie.title}</Text>
          <View style={styles.metadata} pointerEvents="box-none">
            <View pointerEvents="none"><Rating rating={log.rating} /></View>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded }} style={styles.views} onPress={onToggle}>
              <Text style={styles.muted}>{t("{count}회 관람", { count: entries.length })}</Text>
              <Ionicons name={expanded ? "chevron-up" : "chevron-down"} color={colors.muted} size={15} />
            </Pressable>
          </View>
          {!!log.review && <Text style={styles.review} numberOfLines={2} pointerEvents="none">{log.spoiler ? t("스포일러가 포함된 감상") : log.review}</Text>}
          {expanded && <ViewingHistory item={item} />}
        </View>
      </View>
    </View>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  heading: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 22,
    borderBottomWidth: 2, borderBottomColor: colors.text, paddingBottom: 10,
  },
  monthTitle: { fontSize: 20, color: colors.text, fontWeight: "800", letterSpacing: -0.6 },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingVertical: 16, borderBottomWidth: 1, borderColor: colors.border },
  day: { width: 44, gap: 5 },
  dayNumber: { color: colors.text, fontSize: 20, fontWeight: "800", letterSpacing: -0.8, fontVariant: ["tabular-nums"] },
  month: { fontSize: 12, fontWeight: "700", color: colors.muted, letterSpacing: 0.4 },
  poster: { width: 64, borderRadius: 0 },
  details: { flex: 1 },
  title: { color: colors.text, fontSize: 18, lineHeight: 23, fontWeight: "800", letterSpacing: -0.5 },
  metadata: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 10, marginTop: 2 },
  rating: { color: colors.accentText, fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"] },
  views: { flexDirection: "row", gap: 3, alignItems: "center", minHeight: 42 },
  muted: { fontSize: 14, fontWeight: "600", color: colors.muted },
  review: { color: colors.secondary, fontSize: 15, lineHeight: 23 },
  history: { marginTop: 12, borderTopWidth: 1, borderTopColor: colors.border },
  historyEntry: { borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: 6 },
  historyLine: { minHeight: 34, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  date: { color: colors.muted, marginRight: "auto", fontVariant: ["tabular-nums"], fontSize: 14 },
  view: { color: colors.text, fontSize: 14, fontWeight: "700" },
  rewatch: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 4 },
}));

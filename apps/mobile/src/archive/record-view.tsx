import { useI18n } from "@moviemo/i18n/client";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "../typography";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { ArchiveLog, Movie } from "@moviemo/types";
import { createThemedStyles, useAppearance } from "../appearance";
import { MovieWatchAvailability, type useWatchAvailability } from "../movie-detail/movie-watch-availability";
import { Poster } from "./components";
import { recordSummary } from "./record-model";

interface FilmInfoProps {
  origin: string;
  movie: Movie;
  reading: boolean;
  saved: boolean;
  offers: ReturnType<typeof useWatchAvailability>;
  onToggleWatchlist?: () => void;
  onDetails?: () => void;
}

export function RecordFilm({ origin, movie, reading, saved, offers, onToggleWatchlist, onDetails }: FilmInfoProps) {
  const { t } = useI18n();
  const styles = useStyles();
  const { colors } = useAppearance();
  const [expanded, setExpanded] = useState(false);
  const [longSynopsis, setLongSynopsis] = useState(false);
  const director = "director" in movie && typeof movie.director === "string" ? movie.director : "";
  return (
    <View>
      <View style={styles.summary}>
        <Poster movie={movie} origin={origin} style={reading ? styles.poster : styles.editorPoster} />
        <View style={styles.facts}>
          {reading && <Text style={styles.title}>{movie.title}</Text>}
          {!reading && !!movie.originalTitle && movie.originalTitle !== movie.title && (
            <Text style={styles.original}>{movie.originalTitle}</Text>
          )}
          <Text style={reading ? styles.muted : styles.editorMeta}>
            {movie.year ?? t("개봉일 미정")}{director && " · " + director}
            {movie.genres.length ? "\n" + movie.genres.map(genre => t(genre)).join(" / ") : ""}
          </Text>
          {!reading && !!movie.description && (
            <Text style={styles.editorMeta} numberOfLines={expanded ? undefined : 3}
              onTextLayout={event => { if (event.nativeEvent.lines.length >= 3) setLongSynopsis(true); }}>
              {movie.description}
            </Text>
          )}
          <View style={styles.links}>
            {!reading && longSynopsis && (
              <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)}
                hitSlop={5} style={styles.linkButton}>
                <Text style={styles.link}>{expanded ? t("접기") : t("더보기")}</Text>
              </Pressable>
            )}
            {onDetails && movie.source === "tmdb" && (
              <Pressable accessibilityRole="button" onPress={onDetails} style={styles.detailButton}>
                <Text style={styles.link}>{t("상세 보기")}</Text>
                <Ionicons name="arrow-forward" color={colors.muted} size={15} />
              </Pressable>
            )}
          </View>
        </View>
      </View>
      {onToggleWatchlist && (
        <Pressable accessibilityRole="button" accessibilityState={{ selected: saved }} onPress={onToggleWatchlist}
          style={[styles.watchlist, saved && styles.saved]}>
          <Ionicons name={saved ? "bookmark" : "bookmark-outline"} size={19} color={saved ? colors.accent : colors.text} />
          <Text style={[styles.watchlistLabel, saved && styles.accent]}>{saved ? t("보고 싶은 영화에 저장했어요") : t("보고 싶은 영화에 저장")}</Text>
        </Pressable>
      )}
      {movie.source === "tmdb" && <MovieWatchAvailability offers={offers} title={movie.title} />}
    </View>
  );
}

interface RecordViewProps {
  entry: ArchiveLog;
  history: ArchiveLog[];
  onSelect: (entry: ArchiveLog) => void;
}

export function RecordView({ entry, history, onSelect }: RecordViewProps) {
  const { t } = useI18n();
  const styles = useStyles();
  const { tier, scored } = recordSummary(entry);
  return (
    <View style={styles.view}>
      <View style={styles.stats}>
        <View style={styles.stat}>
          <Text style={styles.muted}>{t("별점")}</Text>
          <Text style={[styles.value, styles.accent]}>{entry.rating === null ? t("나중에") : "★ " + entry.rating.toFixed(1)}</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.muted}>{t("본 날")}</Text>
          <Text style={styles.value}>{entry.watchedOn ? entry.watchedOn.slice(5).replace("-", ".") : t("미정")}</Text>
          {!!entry.watchedOn && <Text style={styles.muted}>{entry.watchedOn.slice(0, 4)}</Text>}
        </View>
        <View style={styles.stat}>
          <Text style={styles.muted}>{t("티어")}</Text>
          <Text style={styles.value}>{tier ?? "—"}</Text>
        </View>
      </View>
      {scored.length > 0 && (
        <View style={styles.scores}>
          {scored.map(({ key, label, score }) => (
            <View key={key} style={styles.score}>
              <Text style={styles.theme}>{t(label)}</Text>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${score * 20}%` }]} />
              </View>
              <Text style={styles.label}>{score.toFixed(1)}</Text>
            </View>
          ))}
        </View>
      )}
      <View style={styles.writing}>
        {entry.spoiler && <Text style={styles.spoiler}>{t("스포일러가 있는 리뷰")}</Text>}
        {entry.review.trim()
          ? <Text selectable style={styles.review}>{entry.review}</Text>
          : <Text style={styles.muted}>{t("남긴 감상이 없어요.")}</Text>}
      </View>
      {history.length > 1 && (
        <View style={styles.scores}>
          <Text style={styles.label}>{t("이 영화와의 기록 {count}회", { count: history.length })}</Text>
          {history.map(log => (
            <Pressable key={log.id} accessibilityRole="button" accessibilityState={{ selected: log.id === entry.id }}
              style={[styles.previous, log.id === entry.id && styles.saved]} onPress={() => onSelect(log)}>
              <Text style={styles.label}>{log.watchedOn.replaceAll("-", ".") || t("관람일 미정")}</Text>
              <Text style={styles.label}>{log.rating === null ? t("미평가") : "★ " + log.rating.toFixed(1)}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  summary: { flexDirection: "row", alignItems: "flex-start", gap: 16 },
  poster: { width: 92, aspectRatio: 2 / 3, borderRadius: 12 },
  facts: { flex: 1, gap: 6 },
  title: { fontSize: 21, color: colors.text, fontWeight: "800", letterSpacing: -0.7 },
  original: { fontSize: 17, fontWeight: "800", letterSpacing: -0.3, lineHeight: 22, color: colors.text },
  editorPoster: { width: 96, aspectRatio: 2 / 3, borderRadius: 8 },
  editorMeta: { fontSize: 13, color: colors.muted, lineHeight: 20 },
  muted: { fontSize: 14, color: colors.muted, lineHeight: 21 },
  link: { color: colors.secondary, fontSize: 14, fontWeight: "600", textDecorationLine: "underline", paddingVertical: 5 },
  links: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  linkButton: { minHeight: 38, justifyContent: "center" },
  detailButton: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 38, marginLeft: "auto" },
  watchlist: {
    flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", minHeight: 50, borderRadius: 25,
    borderWidth: 1.5, borderColor: colors.text, marginTop: 22, paddingHorizontal: 10,
  },
  saved: { backgroundColor: colors.tint, borderColor: colors.accent },
  watchlistLabel: { fontSize: 17, fontWeight: "700", color: colors.text },
  view: { gap: 20 },
  stats: { flexDirection: "row", paddingVertical: 16, borderColor: colors.border, borderTopWidth: 1, borderBottomWidth: 1 },
  stat: { flex: 1, alignItems: "center", gap: 4 },
  value: { color: colors.text, fontSize: 22, fontWeight: "800", letterSpacing: -0.8 },
  accent: { color: colors.accent },
  scores: { gap: 10 },
  score: { flexDirection: "row", alignItems: "center", gap: 14 },
  theme: { color: colors.secondary, fontSize: 15, width: 62 },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.subtle, flex: 1 },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.accent },
  label: { fontSize: 15, fontWeight: "600", color: colors.text },
  writing: { gap: 9 },
  spoiler: { color: colors.accentText, fontSize: 14, fontWeight: "700" },
  review: { fontSize: 17, lineHeight: 29, color: colors.text },
  previous: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "center",
    minHeight: 48, borderRadius: 12, backgroundColor: colors.subtle, paddingHorizontal: 14,
  },
}));

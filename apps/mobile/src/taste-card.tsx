import { useI18n } from "@moviemo/i18n/client";
import { useMemo, useState } from "react";
import { FeedbackButton } from "./press-feedback";
import { TasteResult, useEntrance } from "./taste-motion";
import { Animated, StyleSheet, View } from "react-native";
import { Text } from "./typography";
import type { FilmLog } from "@moviemo/domain";
import type { TasteInsight } from "@moviemo/domain/taste-insights";
import { createThemedStyles } from "./appearance";
import { useArchive } from "./archive";
import { Chip, Poster } from "./archive/components";
import { tasteCardFilms, type RankMode } from "./taste-card-model";

const posterCount = 3;

interface TasteCardProps {
  insight: TasteInsight;
  latest: FilmLog[];
}

export function TasteCard({ insight, latest }: TasteCardProps) {
  const { t } = useI18n();
  const styles = useStyles();
  const { origin, openMovie, archive } = useArchive();
  const [mode, setMode] = useState<RankMode>("liked");
  const [expanded, setExpanded] = useState(false);
  const { rank, compare } = insight;
  const films = useMemo(() => tasteCardFilms(insight, mode, latest, archive.catalog), [insight, mode, latest, archive.catalog]);
  const remaining = films.length - posterCount;

  function selectMode(next: RankMode) {
    setMode(next);
    setExpanded(false);
  }

  return (
    <View style={styles.card}>
      <Text style={styles.heading}>{insight.label}</Text>
      {rank ? (
        <>
          <View style={styles.controls}>
            <Chip label={t("좋아한 순")} selected={mode === "liked"} onPress={() => selectMode("liked")} />
            <Chip label={t("많이 본 순")} selected={mode === "watched"} onPress={() => selectMode("watched")} />
          </View>
          {rank[mode].map((row, index) => (
            <TasteResult index={index} style={styles.line} key={mode + row.name}>
              <Text style={styles.label}>{t("{rank}위 {genre}", { rank: index + 1, genre: t(row.name) })}</Text>
              <Text style={styles.body}>{mode === "liked"
                ? t("★ {score} · {count}편", { score: row.average.toFixed(1), count: row.count })
                : t("{count}편 · ★ {score}", { score: row.average.toFixed(1), count: row.count })}</Text>
            </TasteResult>
          ))}
          <Text style={styles.body}>{t(rank.criteria[mode])}</Text>
          <Text style={styles.label}>{t("1위 {genre}에 남긴 별점", { genre: t(rank[mode][0]?.name ?? "") })}</Text>
        </>
      ) : <Text style={styles.body}>{insight.sentence}</Text>}
      {insight.bars?.map(row => <RatingBar key={row.label} label={row.label} rating={row.average} />)}
      {compare && (
        <>
          <RatingBar label={compare.baseLabel} rating={compare.base} />
          <RatingBar label={compare.valueLabel} rating={compare.value} />
        </>
      )}
      <View style={styles.posters}>
        {films.slice(0, posterCount).map(({ movie, log }, index) => (
          <TasteResult key={movie.id} style={styles.film} index={index}>
            <FeedbackButton onPress={() => openMovie(movie, log)} accessibilityRole="button">
              <Poster movie={movie} origin={origin} style={styles.poster} />
              <Text numberOfLines={2} style={styles.label}>{movie.title}</Text>
              <Text style={styles.body}>★ {log.rating?.toFixed(1)}</Text>
            </FeedbackButton>
          </TasteResult>
        ))}
      </View>
      {remaining > 0 && (
        <Chip label={expanded ? t("접기") : t("나머지 {remaining}편 보기", { remaining })} onPress={() => setExpanded(value => !value)} />
      )}
      {expanded && films.slice(posterCount).map(({ movie, log }) => (
        <FeedbackButton key={movie.id} onPress={() => openMovie(movie, log)} style={styles.line} accessibilityRole="button">
          <Text style={styles.label}>{movie.title}</Text>
          <Text style={styles.body}>★ {log.rating?.toFixed(1)}</Text>
        </FeedbackButton>
      ))}
      {insight.stats.map(([label, value]) => <Text key={label} style={styles.body}>{label}　{value}</Text>)}
    </View>
  );
}

function RatingBar({ label, rating }: { label: string; rating: number }) {
  const styles = useStyles();
  const { t } = useI18n();
  const fill = useEntrance(320);
  const percent = Math.max(0, Math.min(5, rating)) * 20;
  return (
    <View style={styles.line} accessible accessibilityLabel={t("{label} {score}점", { label: t(label), score: rating.toFixed(1) })}>
      <Text style={styles.label}>{t(label)}</Text>
      <View style={styles.track}>
        <Animated.View style={[styles.fill, { width: `${percent}%`, transform: [{ scaleX: fill }] }]} />
      </View>
      <Text style={styles.body}>{rating.toFixed(1)}</Text>
    </View>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  card: { padding: 16, borderRadius: 18, gap: 12, backgroundColor: colors.card },
  heading: { color: colors.text, fontSize: 20, fontWeight: "800" },
  body: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  label: { flexShrink: 1, fontSize: 14, fontWeight: "700", color: colors.text },
  line: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, minHeight: 32 },
  controls: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  posters: { flexDirection: "row", gap: "5%" },
  film: { width: "30%", gap: 4 },
  poster: { width: "100%" },
  track: { flex: 1, height: 7, backgroundColor: colors.subtle, borderRadius: 8 },
  fill: { height: "100%", transformOrigin: "left center", backgroundColor: colors.accent, borderRadius: 8 },
}));

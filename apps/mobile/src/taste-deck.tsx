import { useI18n } from "@moviemo/i18n/client";
import { useRef, useState, type ComponentRef } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { MIN_RATED, type TasteInsight } from "@moviemo/domain/taste-insights";
import { createThemedStyles, useAppearance } from "./appearance";
import { useArchive } from "./archive";
import { figureCard } from "./discovery-model";
import type { useTaste } from "./use-taste";

interface DeckProps {
  width: number;
  taste: ReturnType<typeof useTaste>;
  onClose: () => void;
  onSearch: () => void;
  onOpenInsight: (insightId: string) => void;
}

export function TasteDeck({ width, taste, onClose, onSearch, onOpenInsight }: DeckProps) {
  const { t } = useI18n();
  const styles = useStyles();
  const { colors, isDark } = useAppearance();
  const gradient = isDark
    ? "linear-gradient(150deg, #27273beb, #202b44eb)"
    : "linear-gradient(150deg, #eeebfaeb, #d8e0f6eb)";
  return (
    <View style={[styles.deck, { backgroundImage: gradient }]}>
      <Pressable style={styles.close} accessibilityRole="button" onPress={onClose}>
        <Ionicons name="close" color={colors.text} size={18} />
        <Text style={styles.label}>{t("닫기")}</Text>
      </Pressable>
      {taste.insights.length ? (
        <Carousel key={width} width={width} insights={taste.insights} onOpen={onOpenInsight} />
      ) : (
        <ScrollView contentContainerStyle={styles.preview} showsVerticalScrollIndicator={false} nestedScrollEnabled>
          <TastePreview taste={taste} onSearch={onSearch} />
        </ScrollView>
      )}
    </View>
  );
}

function TastePreview({ taste: { latest, ratedCount }, onSearch }: Pick<DeckProps, "taste" | "onSearch">) {
  const { t } = useI18n();
  const styles = useStyles();
  const { colors } = useAppearance();
  const { archive } = useArchive();
  const remaining = MIN_RATED - ratedCount;
  const ratedFilms = latest
    .filter(log => log.rating !== null)
    .sort((left, right) => (right.watchedOn || right.createdAt).localeCompare(left.watchedOn || left.createdAt))
    .slice(0, 3);
  const showSample = ratedCount === 0;
  let hint = t("더 많은 영화에 별점을 남기면 취향을 발견할 수 있어요.");
  if (showSample) hint = t("영화 {remaining}편에 별점을 남기면 내 취향을 분석해요.", { remaining });
  else if (remaining > 0) hint = t("영화 {remaining}편만 더 평가하면 내 취향을 분석해요.", { remaining });

  return (
    <View style={styles.sample}>
      <Text style={styles.label}>{showSample ? t("취향 카드 예시") : t("내 기록")}</Text>
      <Text style={styles.title}>{showSample ? t("SF 영화에 별점을\n더 후하게 줬어요") : t("지금까지\n{ratedCount}편을 평가했어요", { ratedCount })}</Text>
      {showSample ? (
        <View style={styles.ratings}>
          <View><Text style={styles.muted}>{t("SF 평균")}</Text><Text style={[styles.score, styles.accent]}>★ 4.7</Text></View>
          <View><Text style={styles.muted}>{t("전체 평균")}</Text><Text style={styles.score}>★ 4.1</Text></View>
        </View>
      ) : ratedFilms.map(log => {
        const movie = archive.catalog.find(item => item.id === log.movieId);
        if (!movie) return null;
        return (
          <View key={movie.id} style={styles.film}>
            <View style={styles.filmName}>
              <Text numberOfLines={1} style={styles.label}>{movie.title}</Text>
              <Text numberOfLines={1} style={styles.muted}>{movie.genres.slice(0, 2).map(genre => t(genre)).join(" · ")}</Text>
            </View>
            <Text style={[styles.label, styles.accent]}>★ {log.rating?.toFixed(1)}</Text>
          </View>
        );
      })}
      <Text style={styles.hint}>{hint}</Text>
      <Pressable accessibilityRole="button" onPress={onSearch} style={styles.record}>
        <Text style={styles.recordLabel}>{t("영화에 별점 남기기")}</Text>
        <Ionicons name="arrow-forward" color={colors.onAction} size={18} />
      </Pressable>
    </View>
  );
}

interface CarouselProps {
  insights: TasteInsight[];
  width: number;
  onOpen: (id: string) => void;
}

function Carousel({ insights, width, onOpen }: CarouselProps) {
  const { locale, t } = useI18n();
  const styles = useStyles();
  const { colors, isDark } = useAppearance();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [position, setPosition] = useState(0);
  const index = Math.min(insights.length - 1, position);
  const cardWidth = Math.min(300, Math.max(165, width * 0.55));
  const cardHeight = Math.min(320, Math.max(230, width * 0.7));
  const gradient = isDark
    ? "linear-gradient(155deg, #2c2c40f0, #262d44df)"
    : "linear-gradient(155deg, #fffffff0, #eef2ffdf)";
  const step = cardWidth + 12;

  function move(direction: number) {
    const nextIndex = (index + direction + insights.length) % insights.length;
    scroll.current?.scrollTo({ x: nextIndex * step, animated: true });
    setPosition(nextIndex);
  }

  return (
    <View style={styles.carousel}>
      <ScrollView
        horizontal ref={scroll} style={styles.scroll} decelerationRate="fast" snapToInterval={step}
        showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: (width - cardWidth) / 2, gap: 12 }}
        onMomentumScrollEnd={event => setPosition(Math.max(0, Math.round(event.nativeEvent.contentOffset.x / step)))}
      >
        {insights.map(insight => {
          const card = figureCard(insight, locale);
          return (
            <Pressable key={insight.id} accessibilityRole="button" onPress={() => onOpen(insight.id)}
              style={[styles.card, { width: cardWidth, minHeight: cardHeight, backgroundImage: gradient }]}>
              <Text style={styles.label} numberOfLines={2}>{insight.label}</Text>
              <Text style={styles.title} numberOfLines={2} adjustsFontSizeToFit>{card.title}</Text>
              <View style={styles.lines}>
                {card.lines.map((line, lineIndex) => (
                  <Text style={[styles.stat, !lineIndex && styles.accent]} numberOfLines={1} key={lineIndex}>
                    <Text style={styles.accent}>•  </Text>{line}
                  </Text>
                ))}
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
      {insights.length > 1 && (
        <View style={styles.navigation}>
          <Pressable accessibilityRole="button" accessibilityLabel={t("이전 취향")} style={styles.arrow} onPress={() => move(-1)}>
            <Ionicons name="chevron-back" color={colors.text} size={21} />
          </Pressable>
          <Text style={styles.label}>{index + 1} / {insights.length}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={t("다음 취향")} style={styles.arrow} onPress={() => move(1)}>
            <Ionicons name="chevron-forward" color={colors.text} size={21} />
          </Pressable>
        </View>
      )}
    </View>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  deck: { ...StyleSheet.absoluteFill, paddingTop: 14, paddingBottom: 14 },
  close: {
    backgroundColor: colors.card, minHeight: 44, borderRadius: 24, paddingHorizontal: 14, marginRight: 14,
    flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-end",
  },
  preview: { flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 12 },
  sample: { width: "100%", maxWidth: 340, padding: 20, borderRadius: 24, backgroundColor: colors.card },
  label: { color: colors.text, fontWeight: "700", fontSize: 15 },
  title: { color: colors.text, fontWeight: "800", fontSize: 22, letterSpacing: -0.9, marginTop: 10, marginBottom: 18 },
  ratings: { flexDirection: "row", gap: 26, flexWrap: "wrap" },
  muted: { color: colors.muted, fontSize: 14 },
  score: { color: colors.text, fontSize: 21, fontWeight: "800", marginTop: 3 },
  accent: { color: colors.accentText },
  film: { flexDirection: "row", gap: 12, alignItems: "center", minHeight: 52, borderBottomWidth: 1, borderColor: colors.border },
  filmName: { flex: 1 },
  hint: { marginTop: 18, marginBottom: 12, fontSize: 15, lineHeight: 22, color: colors.secondary },
  record: { borderRadius: 24, backgroundColor: colors.action, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 44 },
  recordLabel: { fontSize: 16, fontWeight: "700", color: colors.onAction },
  carousel: { flex: 1, justifyContent: "center", gap: 24 },
  scroll: { flexGrow: 0 },
  card: { borderWidth: 1, borderColor: colors.card, borderRadius: 20, padding: 16 },
  lines: { marginTop: "auto", gap: 4 },
  stat: { fontSize: 16, color: colors.secondary },
  navigation: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 20 },
  arrow: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: colors.card },
}));

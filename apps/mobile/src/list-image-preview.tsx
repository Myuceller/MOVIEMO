import { formatMonth } from "./language-preference";
import { defineMessage, getTranslator, type Locale } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { useRef, useState, type ComponentRef } from "react";
import { Alert, Modal, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import type { ArchiveLog, ArchiveMovie, TierListContent } from "@moviemo/types";
import { createThemedStyles } from "./appearance";
import { Action, Chip, Poster } from "./archive/components";
import { calendarCells } from "./archive/model";
import { shareImage } from "./share-image";

type CalendarImage = {
  month: string;
  logs: ArchiveLog[];
  getCover: (day: string) => ArchiveMovie | undefined;
};
type PreviewProps = {
  origin: string;
  owner?: string;
  onClose: () => void;
} & ({ calendar: CalendarImage; tier?: never } | { calendar?: never; tier: TierListContent });

const shapes = { white: defineMessage("흰색 4:5"), black: defineMessage("검정 4:5"), story: defineMessage("스토리 9:16") };
const rankColors = ["#f5c5b9", "#f7d6b2", "#f6e5b4", "#cce6d3", "#c9dfea", "#ded6ef", "#e5dce0"];

function calendarContent(calendar: CalendarImage, locale: Locale) {
  const days = calendarCells(calendar.month);
  const weeks = Array.from({ length: days.length / 7 }, (_, index) => days.slice(index * 7, index * 7 + 7));
  const movies = new Set(calendar.logs.map(log => log.movieId));
  const bestLog = calendar.logs.reduce<ArchiveLog | null>((best, log) =>
    (log.rating ?? -1) > (best?.rating ?? -1) ? log : best, null);
  const bestMovieIds = bestLog ? new Set(calendar.logs.filter(log => log.rating === bestLog.rating).map(log => log.movieId)) : null;
  const t = getTranslator(locale);
  const best = bestLog?.rating != null && bestMovieIds
    ? t("이달의 최고 별점  ★ {rating}  ·  {count}편", { rating: bestLog.rating.toFixed(1), count: bestMovieIds.size })
    : null;
  return { weeks, count: movies.size, title: formatMonth(calendar.month, locale, true), best };
}

function tierContent(tier: TierListContent, width: number, height: number) {
  const rows = tier.ranks.map(rank => ({
    ...rank,
    movies: tier.items.filter(item => item.rankId === rank.id).map(item => item.movie),
  }));
  // 등급별 줄 수를 먼저 계산해 포스터나 하단 서명이 잘리지 않는 가장 큰 크기를 고른다.
  const usableWidth = width * 0.72;
  let columns = 4;
  const count = rows.reduce((sum, row) => sum + row.movies.length, 0);
  while (columns <= count + 4) {
    const lineHeight = usableWidth / columns * 1.5;
    const total = rows.reduce((sum, row) => sum + Math.max(12, Math.ceil(row.movies.length / columns) * lineHeight), 0);
    if (total <= height * 0.72) break;
    columns++;
  }
  const posterWidth = usableWidth / columns;
  return { rows, count, posterWidth };
}

export function ListImagePreview({ origin, owner, tier, calendar, onClose }: PreviewProps) {
  const { locale, t } = useI18n();
  const styles = useStyles();
  const window = useWindowDimensions();
  const [shape, setShape] = useState<keyof typeof shapes>("white");
  const [sharing, setSharing] = useState(false);
  const image = useRef<ComponentRef<typeof View>>(null);
  const loaded = useRef(new Set<string>());
  const width = Math.min(window.width - 56, 380);
  const height = width * (shape === "story" ? 16 / 9 : 5 / 4);
  const month = calendar && calendarContent(calendar, locale);
  const board = tier && tierContent(tier, width, height);
  const ink = shape === "black" ? "#fff" : "#161616";
  const line = shape === "black" ? "#2b2b2b" : "#e6e6e3";
  const backgroundColor = shape === "black" ? "#121212" : "#fff";
  const movies = board ? board.rows.flatMap(row => row.movies)
    : (month?.weeks.flatMap(week => week.flatMap(day => day ? calendar?.getCover(day) ?? [] : [])) ?? []);

  async function saveImage() {
    if (movies.some(movie => !loaded.current.has(movie.poster))) {
      Alert.alert(t("포스터를 불러오고 있어요."), t("이미지가 표시되면 다시 시도해 주세요."));
      return;
    }
    setSharing(true);
    try {
      await shareImage(image);
    } catch {
      Alert.alert(t("이미지를 공유하지 못했어요."), t("잠시 후 다시 시도해 주세요."));
    } finally {
      setSharing(false);
    }
  }

  function poster(movie: ArchiveMovie, posterWidth: number, posterHeight: number) {
    return <Poster key={movie.id} movie={movie} origin={origin} onReady={() => loaded.current.add(movie.poster)}
      style={{ width: posterWidth, height: posterHeight, aspectRatio: undefined, borderRadius: 0 }} />;
  }

  return (
    <Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <ScrollView style={styles.surface} contentContainerStyle={styles.content}>
        <View style={styles.top}>
          <Text style={styles.heading}>{month ? t("달력 저장") : t("티어표 저장")}</Text>
          <Chip label={t("닫기")} onPress={onClose} />
        </View>
        <View style={styles.choices}>
          {(Object.keys(shapes) as (keyof typeof shapes)[]).map(key => (
            <Chip key={key} label={t(shapes[key])} selected={shape === key} onPress={() => setShape(key)} />
          ))}
        </View>
        <View ref={image} collapsable={false}
          style={{ width, height, backgroundColor, padding: width * 0.045, alignSelf: "center", justifyContent: "space-between" }}>
          <View style={styles.top}>
            <Text style={[styles.title, { color: ink, fontSize: width * 0.061 }]} adjustsFontSizeToFit numberOfLines={2} allowFontScaling={false}>
              {tier?.title ?? month?.title}
            </Text>
            <Text style={styles.count} allowFontScaling={false}>{t("영화 {count}편", { count: board?.count ?? month?.count ?? 0 })}</Text>
          </View>
          {month && calendar && (
            <>
              <View>
                {month.weeks.map((week, index) => (
                  <View key={index} style={styles.week}>
                    {week.map((day, column) => {
                      const movie = day && calendar.getCover(day);
                      const cellWidth = width * 0.127;
                      const cellHeight = Math.min(cellWidth * 1.5, height * 0.72 / month.weeks.length);
                      return (
                        <View key={column} style={{ width: cellWidth, height: cellHeight, backgroundColor: day ? line : backgroundColor }}>
                          {movie ? poster(movie, cellWidth, cellHeight) : null}
                          {!!day && <Text style={[styles.day, { color: ink, backgroundColor }]} allowFontScaling={false}>{Number(day.slice(-2))}</Text>}
                        </View>
                      );
                    })}
                  </View>
                ))}
              </View>
              {shape === "story" && !!month.best && <Text style={[styles.best, { color: ink }]} allowFontScaling={false}>{month.best}</Text>}
            </>
          )}
          {board && (
            <View style={{ borderTopWidth: 1, borderColor: ink }}>
              {board.rows.map((row, index) => (
                <View key={row.id} style={[styles.rank, { borderColor: line }]}>
                  <View style={[styles.rankName, { backgroundColor: rankColors[index % rankColors.length] }]}>
                    <Text style={styles.rankText} numberOfLines={1} adjustsFontSizeToFit allowFontScaling={false}>{row.name}</Text>
                  </View>
                  <View style={styles.films}>
                    {row.movies.map(movie => poster(movie, board.posterWidth, board.posterWidth * 1.5))}
                  </View>
                </View>
              ))}
            </View>
          )}
          <View style={styles.top}>
            <Text style={[styles.owner, { color: ink }]} numberOfLines={1} allowFontScaling={false}>{owner}</Text>
            <Text style={[styles.brand, { color: ink }]} allowFontScaling={false}>{t("무비모")}</Text>
          </View>
        </View>
        {tier && <Text style={styles.note}>{t("미분류 영화는 공유 이미지에 포함되지 않아요.")}</Text>}
        <Action label={sharing ? t("준비 중…") : t("이미지 저장 · 공유")} disabled={sharing} onPress={() => void saveImage()} />
      </ScrollView>
    </Modal>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  surface: { backgroundColor: colors.subtle },
  content: { padding: 20, gap: 18, paddingBottom: 48 },
  top: { flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "space-between" },
  heading: { color: colors.text, fontWeight: "700", fontSize: 21 },
  choices: { flexDirection: "row", gap: 6, flexWrap: "wrap", justifyContent: "center" },
  title: { fontWeight: "800", flex: 1, letterSpacing: -0.7 },
  count: { fontWeight: "700", fontSize: 13, color: "#ff4b21" },
  week: { flexDirection: "row", justifyContent: "space-between", marginBottom: 1 },
  day: { position: "absolute", left: 1, top: 1, textAlign: "center", fontWeight: "600", fontSize: 10, width: 15, lineHeight: 14 },
  best: { textAlign: "center", fontWeight: "700", fontSize: 14 },
  rank: { flexDirection: "row", minHeight: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  rankName: { alignItems: "center", justifyContent: "center", width: "18%", paddingHorizontal: 2 },
  rankText: { fontSize: 10, color: "#161616", fontWeight: "800" },
  films: { flex: 1, flexDirection: "row", flexWrap: "wrap" },
  owner: { fontSize: 12, flex: 1 },
  brand: { fontSize: 15, fontWeight: "800", letterSpacing: -0.5 },
  note: { fontSize: 14, color: colors.muted, textAlign: "center" },
}));

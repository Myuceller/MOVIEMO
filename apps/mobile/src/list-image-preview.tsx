import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { useMemo, useRef, useState, type ComponentRef } from "react";
import { Modal, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { Text } from "./typography";
import type { ArchiveMovie, TierListContent } from "@moviemo/types";
import { createThemedStyles } from "./appearance";
import { Action, Chip } from "./archive/components";
import { ArchivePoster } from "./archive/archive-poster";
import { summarizeCalendar, type CalendarImage } from "./archive/calendar-image";
import { CalendarImageView } from "./archive/calendar-image-view";
import { shareImage } from "./share-image";
import { AlertHost, showAlert } from "./app-alert";

type PreviewProps = {
  origin: string;
  owner?: string;
  onClose: () => void;
} & ({ calendar: CalendarImage; tier?: never } | { calendar?: never; tier: TierListContent });

const shapes = { white: defineMessage("흰색 4:5"), black: defineMessage("검정 4:5"), story: defineMessage("스토리 9:16") };
const rankColors = ["#f5c5b9", "#f7d6b2", "#f6e5b4", "#cce6d3", "#c9dfea", "#ded6ef", "#e5dce0"];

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
  const { t } = useI18n();
  const styles = useStyles();
  const window = useWindowDimensions();
  const [shape, setShape] = useState<keyof typeof shapes>("white");
  const [sharing, setSharing] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [posterResults, setPosterResults] = useState(() => new Map<string, "image" | "title">());
  const image = useRef<ComponentRef<typeof View>>(null);
  const width = Math.min(window.width - 56, 380);
  const height = width * (shape === "story" ? 16 / 9 : 5 / 4);
  const month = useMemo(() => calendar && summarizeCalendar(calendar), [calendar]);
  const board = tier && tierContent(tier, width, height);
  const ink = shape === "black" ? "#fff" : "#161616";
  const line = shape === "black" ? "#2b2b2b" : "#e6e6e3";
  const backgroundColor = shape === "black" ? "#121212" : "#fff";
  const story = shape === "story";

  function posterKey(movie: ArchiveMovie, slot = "tier") {
    return [attempt, slot, movie.id, movie.poster].join(":");
  }

  const posters = new Map<string, string>();
  if (board) {
    for (const row of board.rows) {
      for (const movie of row.movies) posters.set(posterKey(movie), movie.title);
    }
  }
  if (month) {
    for (const cell of month.weeks.flat()) {
      if (cell?.movie) posters.set(posterKey(cell.movie, String(cell.day)), cell.movie.title);
    }
    if (story && month.top) {
      for (const movie of month.top.movies) posters.set(posterKey(movie, "best"), movie.title);
    }
  }
  let waitingForPosters = false;
  const missingTitles = new Set<string>();
  for (const [key, title] of posters) {
    const content = posterResults.get(key);
    if (!content) waitingForPosters = true;
    if (content === "title") missingTitles.add(title);
  }

  function retryPosters() {
    setAttempt(previous => previous + 1);
    setPosterResults(new Map());
  }

  function changeShape(nextShape: keyof typeof shapes) {
    if (sharing || shape === nextShape) return;
    setShape(nextShape);
    // 스토리로 전환하면 같은 영화도 날짜와 최고작 두 위치에서 각각 준비되어야 한다.
    if (month?.top && (story || nextShape === "story")) retryPosters();
  }

  async function saveImage() {
    if (sharing || waitingForPosters) return;
    setSharing(true);
    try {
      await shareImage(image, { useRenderInContext: true });
    } catch {
      showAlert(t("이미지를 공유하지 못했어요."), t("잠시 후 다시 시도해 주세요."));
    } finally {
      setSharing(false);
    }
  }

  function poster(movie: ArchiveMovie, posterWidth: number, posterHeight: number, slot?: string) {
    const key = posterKey(movie, slot);
    function markReady(content: "image" | "title") {
      setPosterResults(previous => {
        if (previous.get(key) === content) return previous;
        return new Map(previous).set(key, content);
      });
    }
    return (
      <ArchivePoster
        key={key}
        movie={movie}
        origin={origin}
        style={{ width: posterWidth, height: posterHeight, aspectRatio: undefined, borderRadius: 0 }}
        onReady={markReady}
      />
    );
  }

  let saveLabel = t("이미지 저장 · 공유");
  if (waitingForPosters) saveLabel = t("포스터를 불러오고 있어요.");
  if (sharing) saveLabel = t("준비 중…");

  return (
    <Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <ScrollView style={styles.surface} contentContainerStyle={styles.content}>
        <View style={styles.top}>
          <Text style={styles.heading}>{month ? t("달력 저장") : t("티어표 저장")}</Text>
          <Chip label={t("닫기")} onPress={onClose} />
        </View>
        <View style={styles.choices}>
          {(Object.keys(shapes) as (keyof typeof shapes)[]).map(key => (
            <Chip key={key} label={t(shapes[key])} selected={shape === key} onPress={() => changeShape(key)} />
          ))}
        </View>
        <View ref={image} collapsable={false}
          style={{ width, height, backgroundColor, padding: month ? 0 : width * 0.045, alignSelf: "center", justifyContent: "space-between" }}>
          {month && (
            <CalendarImageView month={month} owner={owner ?? ""} story={story} dark={shape === "black"}
              width={width} height={height} poster={poster} />
          )}
          {board && (
            <View style={styles.top}>
              <Text style={[styles.title, { color: ink, fontSize: width * 0.061 }]} adjustsFontSizeToFit numberOfLines={2} allowFontScaling={false}>
                {tier?.title}
              </Text>
              <Text style={styles.count} allowFontScaling={false}>{t("영화 {count}편", { count: board.count })}</Text>
            </View>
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
          {tier && (
            <View style={styles.top}>
              <Text style={[styles.owner, { color: ink }]} numberOfLines={1} allowFontScaling={false}>{owner}</Text>
              <Text style={[styles.brand, { color: ink }]} allowFontScaling={false}>{t("무비모")}</Text>
            </View>
          )}
        </View>
        {tier && <Text style={styles.note}>{t("미분류 영화는 공유 이미지에 포함되지 않아요.")}</Text>}
        {!waitingForPosters && missingTitles.size > 0 && (
          <>
            <Text accessibilityLiveRegion="polite" style={styles.note}>
              {t("{titles} 포스터를 불러오지 못해 제목으로 표시해요.", { titles: Array.from(missingTitles).join(", ") })}
            </Text>
            <Action secondary label={t("다시 시도")} disabled={sharing} onPress={retryPosters} />
          </>
        )}
        <Action label={saveLabel} disabled={sharing || waitingForPosters} onPress={() => void saveImage()} />
      </ScrollView>
      <AlertHost />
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
  rank: { flexDirection: "row", minHeight: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  rankName: { alignItems: "center", justifyContent: "center", width: "18%", paddingHorizontal: 2 },
  rankText: { fontSize: 10, color: "#161616", fontWeight: "800" },
  films: { flex: 1, flexDirection: "row", flexWrap: "wrap" },
  owner: { fontSize: 12, flex: 1 },
  brand: { fontSize: 15, fontWeight: "800", letterSpacing: -0.5 },
  note: { fontSize: 14, color: colors.muted, textAlign: "center" },
}));

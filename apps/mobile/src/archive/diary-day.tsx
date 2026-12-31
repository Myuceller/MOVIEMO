import { useI18n } from "@moviemo/i18n/client";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { ArchiveLog, ArchiveMovie } from "@moviemo/types";
import { useRef, useState } from "react";
import { Animated, Modal, Platform, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "../typography";
import { FeedbackButton } from "../press-feedback";
import { createThemedStyles, useAppearance } from "../appearance";
import { MoviePicker } from "../catalog";
import { ArchiveEmpty } from "./archive-heading";
import { ArchivePoster } from "./archive-poster";
import { useArchive } from "./context";
import { seoulDate } from "./model";
import { useSheetDrag } from "../sheet-drag";
import { AlertHost } from "../app-alert";

export type DiarySelection = { day: string; pickingMovie: boolean };

export function DiaryDay({ selection, onChange, entries, catalog, coverId, coverError, onCover }: {
  selection: DiarySelection;
  onChange: (selection?: DiarySelection) => void;
  entries: ArchiveLog[];
  catalog: Map<string, ArchiveMovie>;
  coverId?: string;
  coverError?: string;
  onCover?: (day: string, logId: string) => void;
}) {
  const { t, locale } = useI18n();
  const styles = useStyles();
  const { colors } = useAppearance();
  const { origin, openMovie, addViewing } = useArchive();
  const [visible, setVisible] = useState(true);
  const day = selection.day;
  const future = day > seoulDate();
  const dateLabel = new Intl.DateTimeFormat(locale, {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(day + "T00:00:00Z"));
  const pendingEditor = useRef<(() => void) | null>(null);

  function finishDismissal() {
    const open = pendingEditor.current;
    pendingEditor.current = null;
    onChange();
    open?.();
  }

  function dismiss(open?: () => void) {
    // iOS에서는 날짜 모달이 완전히 닫힌 후에 기록 편집 모달을 띄운다.
    pendingEditor.current = open ?? null;
    setVisible(false);
    if (Platform.OS !== "ios") finishDismissal();
  }

  const drag = useSheetDrag({ onDismiss: () => dismiss() });

  return (
    <Modal visible={visible} transparent animationType="fade" onDismiss={Platform.OS === "ios" ? finishDismissal : undefined} onRequestClose={() => dismiss()}>
      <View style={styles.backdrop}>
        <FeedbackButton accessibilityRole="button" accessibilityLabel={t("닫기")} style={StyleSheet.absoluteFill} onPress={() => dismiss()} />
        <Animated.View style={[styles.sheet, drag.style]}>
          <View {...drag.handlers}>
          <View style={styles.grabber} />
          <View style={styles.header}>
            <Text style={styles.title} accessibilityRole="header">
              {selection.pickingMovie ? t("영화 선택") : t("{date}의 장면", { date: dateLabel })}
            </Text>
            <FeedbackButton accessibilityRole="button" accessibilityLabel={t("닫기")} style={styles.close} onPress={() => dismiss()}>
              <Ionicons name="close" size={22} color={colors.text} />
            </FeedbackButton>
          </View>
          </View>
          <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            {selection.pickingMovie ? (
              <MoviePicker exclude={new Set()} onAdd={movie => dismiss(() => addViewing(movie, day))} />
            ) : (
              <>
                {entries.length > 1 && <Text style={styles.helper}>{t("달력에 보여줄 대표 포스터를 골라주세요.")}</Text>}
                {coverError && <Text style={styles.helper} accessibilityRole="alert">{coverError}</Text>}
                {!entries.length && (
                  <ArchiveEmpty title={t("아직 붙이지 않은 포스터")} description={t("이날 본 영화가 있다면 기록해 보세요.")}
                    onPress={future ? undefined : () => onChange({ day, pickingMovie: true })} />
                )}
                {entries.map(log => {
                  const movie = catalog.get(log.movieId);
                  if (!movie) return null;
                  const isCover = coverId === log.id;
                  return (
                    <View key={log.id} style={styles.row}>
                      <FeedbackButton style={styles.record} accessibilityRole="button"
                        onPress={() => dismiss(() => openMovie(movie, log))}>
                        <ArchivePoster movie={movie} origin={origin} style={styles.poster} />
                        <View style={styles.details}>
                          <Text style={styles.movie}>{movie.title}</Text>
                          <Text style={styles.rating}>★ {log.rating?.toFixed(1) ?? t("미평가")}</Text>
                          <Text style={styles.review} numberOfLines={3}>
                            {log.spoiler && log.review ? t("스포일러가 포함된 감상") : log.review || t("아직 남긴 리뷰가 없어요.")}
                          </Text>
                        </View>
                      </FeedbackButton>
                      {entries.length > 1 && onCover && (
                        <FeedbackButton accessibilityRole="radio" accessibilityState={{ checked: isCover }}
                          accessibilityLabel={t("{title} 대표 포스터로 설정", { title: movie.title })} hitSlop={6}
                          style={[styles.cover, isCover && styles.selected]}
                          onPress={() => onCover(day, log.id)}>
                          <Text style={[styles.choice, isCover && styles.chosen]}>{isCover ? t("표시중") : t("표시")}</Text>
                        </FeedbackButton>
                      )}
                    </View>
                  );
                })}
                <FeedbackButton accessibilityRole="button" disabled={future} accessibilityState={{ disabled: future }}
                  style={[styles.add, future && styles.disabled]} onPress={() => onChange({ day, pickingMovie: true })}>
                  <Ionicons name="add" size={18} color={colors.onAction} />
                  <Text style={styles.actionText}>{future ? t("관람 후에 기록할 수 있어요") : t("이 날짜에 영화 기록")}</Text>
                </FeedbackButton>
              </>
            )}
          </ScrollView>
        </Animated.View>
      </View>
      <AlertHost />
    </Modal>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "#0007", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.card, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 20, paddingTop: 14, paddingBottom: 40, maxHeight: "88%",
  },
  grabber: { alignSelf: "center", width: 40, height: 5, borderRadius: 3, marginBottom: 14, backgroundColor: colors.border },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 16 },
  title: { flex: 1, color: colors.text, fontSize: 22, fontWeight: "700", letterSpacing: -0.7 },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: colors.subtle },
  helper: { color: colors.muted, fontSize: 14, marginBottom: 14 },
  row: { flexDirection: "row", gap: 8, paddingVertical: 18, borderTopWidth: 1, borderTopColor: colors.border },
  record: { flex: 1, flexDirection: "row", gap: 14 },
  poster: { width: 86 },
  details: { flex: 1, gap: 8 },
  movie: { fontSize: 17, letterSpacing: -0.5, color: colors.text, fontWeight: "700" },
  rating: { fontSize: 21, fontWeight: "800", color: colors.accentText },
  review: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  cover: { backgroundColor: colors.subtle, paddingHorizontal: 9, paddingVertical: 8, borderRadius: 8, alignSelf: "flex-start" },
  choice: { color: colors.muted, fontSize: 13, fontWeight: "700" },
  selected: { backgroundColor: colors.tint },
  chosen: { color: colors.accentText },
  add: {
    backgroundColor: colors.action, borderRadius: 28, minHeight: 56, flexDirection: "row", gap: 8,
    alignItems: "center", justifyContent: "center", marginTop: 20,
  },
  disabled: { opacity: 0.5 },
  actionText: { fontSize: 17, fontWeight: "700", color: colors.onAction },
}));

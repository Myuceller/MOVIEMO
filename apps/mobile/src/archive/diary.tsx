import { formatMonth } from "../language-preference";
import { useI18n } from "@moviemo/i18n/client";
import Ionicons from "@expo/vector-icons/Ionicons";
import { createThemedStyles, useAppearance } from "../appearance";
import { useEffect, useMemo, useState, useCallback, useRef } from "react";
import {
  FlatList,
  StyleSheet,
  View,
} from "react-native";
import { Text } from "../typography";
import { FeedbackButton } from "../press-feedback";
import { useAuth } from "../auth";
import { createArchiveStorage } from "../session-crypto";
import { ListImagePreview } from "../list-image-preview";
import { useArchive } from "./context";
import { ArchiveHeading } from "./archive-heading";
import { DiaryDay, type DiarySelection } from "./diary-day";
import { DiaryCalendar } from "./calendar";
import { calendarCoverScope, createCalendarCoverStore, dayCover, type CalendarCovers } from "./calendar-covers";
import { ArchiveRow, LoadNotice, useUiStyles } from "./components";
import { ArchivePoster } from "./archive-poster";
import { indexLogs, seoulDate } from "./model";
import { GuideTarget, useGuideScroll } from "../onboarding";
import type { ArchiveLog } from "@moviemo/types";

const coverStore = createCalendarCoverStore(createArchiveStorage);

interface DiaryProps {
  profileName?: string;
  month: string;
  onMonth: (month: string) => void;
}

export function DiaryScreen(props: DiaryProps) {
  const { origin } = useArchive();
  const { session, project } = useAuth();
  const scope = calendarCoverScope(origin, session?.user.id ?? null, project);
  return <Diary key={scope} scope={scope} {...props} />;
}

function Diary({ scope, profileName, month, onMonth }: DiaryProps & { scope: string }) {
  const { t, locale } = useI18n();
  const styles = useStyles();
  const { colors } = useAppearance();
  const uiStyles = useUiStyles();
  const { archive, origin, ready, error, loading, refresh, openMovie } = useArchive();
  const [selection, setSelection] = useState<DiarySelection>();
  const [showMonthly, setShowMonthly] = useState(false);
  const [covers, setCovers] = useState<CalendarCovers>();
  const [coverError, setCoverError] = useState<string>();
  const [pendingCoverSaves, setPendingCoverSaves] = useState(0);
  const [preview, setPreview] = useState(false);
  const list = useRef<FlatList<ArchiveLog>>(null);
  const scrollToGuide = useCallback((y: number) => {
    list.current?.scrollToOffset({ offset: Math.max(0, y - 60), animated: false });
  }, []);
  const guide = useGuideScroll("diary", scrollToGuide);
  const catalog = useMemo(() => new Map(archive.catalog.map(movie => [movie.id, movie])), [archive]);
  const monthly = useMemo(() => archive.logs
    .filter(log => log.watchedOn.startsWith(month + "-"))
    .sort((a, b) => b.watchedOn.localeCompare(a.watchedOn)
      || b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id)),
  [archive, month]);
  const logsByDay = useMemo(() => indexLogs(monthly, "watchedOn"), [monthly]);
  const coverByDay = useMemo(() => new Map(
    Array.from(logsByDay, ([day, entries]) => [day, dayCover(entries, covers?.[day])] as const),
  ), [logsByDay, covers]);
  const monthName = formatMonth(month, locale);

  useEffect(() => {
    let active = true;
    void coverStore.load(scope).then(saved => {
      if (active) setCovers(saved);
    }).catch(() => {
      if (!active) return;
      setCovers({});
      setCoverError(t("대표 포스터를 불러오지 못해 최근 기록으로 표시해요."));
    });
    return () => { active = false; };
  }, [scope, t]);

  async function selectCover(day: string, logId: string) {
    setPendingCoverSaves(count => count + 1);
    try {
      const saved = await coverStore.select(scope, day, logId);
      setCovers(saved);
      setCoverError(undefined);
    } catch {
      setCoverError(t("대표 포스터를 저장하지 못했어요. 다시 선택해 주세요."));
    } finally {
      setPendingCoverSaves(count => count - 1);
    }
  }

  function changeMonth(next: string) {
    setShowMonthly(false);
    onMonth(next);
  }

  function getCover(day: string) {
    const entry = coverByDay.get(day);
    return entry && catalog.get(entry.movieId);
  }

  function dayPoster(day: string) {
    const movie = getCover(day);
    if (!movie) return null;
    const rating = coverByDay.get(day)?.rating;
    return (
      <>
        <ArchivePoster
          style={styles.dayPoster}
          origin={origin}
          movie={movie}
        />
        <Text style={styles.rating} maxFontSizeMultiplier={1.1}>
          <Text style={styles.star}>★</Text> {rating?.toFixed(1) ?? "—"}
        </Text>
      </>
    );
  }

  return (
    <>
      <FlatList
        ref={list}
        scrollEnabled={!guide.isScrollLocked}
        data={showMonthly ? monthly : []}
        keyExtractor={log => log.id}
        style={uiStyles.page}
        contentContainerStyle={styles.content}
        onRefresh={refresh}
        refreshing={ready && loading}
        ListHeaderComponent={(
          <>
            <ArchiveHeading label="02 / DAYS IN FILM" title={t("달력에 남은")} emphasis={t("장면들.")}
              description={t("본 날짜에 포스터를 붙이고, 그날의 감상을 꺼내보세요.")}>
              <FeedbackButton accessibilityRole="button" disabled={!ready} style={[styles.add, !ready && styles.disabled]}
                onPress={() => setSelection({ day: seoulDate(), pickingMovie: true })}>
                <Ionicons name="add" size={18} color={colors.onAction} />
                <Text style={styles.addText}>{t("관람 기록")}</Text>
              </FeedbackButton>
            </ArchiveHeading>
            <View style={styles.paper} onLayout={guide.onTargetLayout}>
              <DiaryCalendar month={month} onMonth={changeMonth}
                onDay={day => setSelection({ day, pickingMovie: false })}
                disabled={!ready} posterForDay={dayPoster}
                countForDay={day => logsByDay.get(day)?.length ?? 0}
              />
              <GuideTarget step="diary" style={styles.guideArea} />
            </View>
            {coverError && <Text accessibilityRole="alert" style={uiStyles.muted}>{coverError}</Text>}
            {(!ready || error) && <LoadNotice error={error} loading={loading} refresh={refresh} />}
            {ready && covers && monthly.length > 0 && (
              <FeedbackButton accessibilityRole="button" style={styles.save} disabled={pendingCoverSaves > 0}
                accessibilityHint={profileName ? t("{name}의 관람 달력 공유하기", { name: profileName }) : t("나의 관람 달력 공유하기")}
                onPress={() => setPreview(true)}>
                <Ionicons name="download-outline" size={18} color={colors.text} />
                <Text style={styles.saveText}>
                  {pendingCoverSaves > 0 ? t("준비 중…") : t("{month} 달력 이미지로 저장", { month: monthName })}
                </Text>
              </FeedbackButton>
            )}
            <Text style={styles.helper}>
              {t("날짜를 눌러 기록을 보거나 대표 포스터를 선택하세요. 관람일이 없는 영화는 컬렉션에 보관돼요.")}</Text>
            {ready && monthly.length > 0 && (
              <FeedbackButton style={styles.monthly} accessibilityRole="button" accessibilityState={{ expanded: showMonthly }}
                onPress={() => setShowMonthly(!showMonthly)}>
                <Text style={styles.saveText}>{t("{month} 관람 기록 {count}회", { month: monthName, count: monthly.length })}</Text>
                <Ionicons name={showMonthly ? "chevron-up" : "chevron-down"} size={18} color={colors.text} />
              </FeedbackButton>
            )}
          </>
        )}
        renderItem={({ item }) => {
          const movie = catalog.get(item.movieId);
          if (!movie) return null;
          return <ArchiveRow origin={origin} movie={movie} log={item} onPress={() => openMovie(movie, item)} />;
        }}
      />
      {preview && (
        <ListImagePreview origin={origin} owner={profileName} calendar={{ month, logs: monthly, coverByDay, catalog }}
          onClose={() => setPreview(false)} />
      )}
      {selection && (
        <DiaryDay selection={selection} onChange={setSelection} entries={logsByDay.get(selection.day) ?? []}
          catalog={catalog} coverId={coverByDay.get(selection.day)?.id} coverError={coverError}
          onCover={covers ? selectCover : undefined} />
      )}
    </>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  content: { width: "100%", alignSelf: "center", maxWidth: 580, paddingHorizontal: 17, paddingBottom: 108 },
  add: {
    alignSelf: "flex-start", backgroundColor: colors.action, minHeight: 48, paddingHorizontal: 22, marginTop: 20,
    borderRadius: 24, flexDirection: "row", gap: 8, alignItems: "center",
  },
  addText: { fontSize: 15, fontWeight: "600", color: colors.onAction },
  disabled: { opacity: 0.5 },
  paper: { backgroundColor: colors.background },
  guideArea: { position: "absolute", top: 0, left: 0, right: 0, height: 300 },
  dayPoster: { width: "100%", height: "100%", aspectRatio: undefined, borderRadius: 0 },
  rating: {
    position: "absolute", bottom: 0, left: 0, right: 0, paddingLeft: 3,
    color: "#fff", fontSize: 11, lineHeight: 17, backgroundColor: "#0008", fontWeight: "600",
  },
  star: { color: "#ff8a66" },
  save: {
    flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", marginTop: 18,
    borderRadius: 24, borderColor: colors.border, borderWidth: 1, minHeight: 48,
  },
  saveText: { color: colors.text, fontWeight: "600", fontSize: 15 },
  helper: { color: colors.muted, fontSize: 14, lineHeight: 23, marginTop: 18 },
  monthly: {
    marginTop: 20, borderTopColor: colors.border, borderTopWidth: 1, minHeight: 52,
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
  },
}));

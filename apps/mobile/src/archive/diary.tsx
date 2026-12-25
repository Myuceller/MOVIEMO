import { createThemedStyles } from "../appearance";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  FlatList,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { MoviePicker } from "../catalog";
import type { Movie } from "@moviemo/types";
import { useAuth } from "../auth";
import { createArchiveStorage } from "../session-crypto";
import { shareImage } from "../share-image";
import { useArchive } from "./context";
import { Calendar } from "./calendar";
import { calendarCoverScope, createCalendarCoverStore, dayCover, type CalendarCovers } from "./calendar-covers";
import { Action, ArchiveRow, Chip, Empty, LoadNotice, Poster, accent, useUiStyles } from "./components";
import { indexLogs, seoulDate } from "./model";

function AddViewing({ day }: { day: string }) {
  const { addViewing } = useArchive();
  const [selecting, setSelecting] = useState(false);
  function select(movie: Movie) {
    setSelecting(false);
    addViewing(movie, day);
  }

  return (
    <>
      <Action secondary label={selecting ? "영화 검색 닫기" : "＋ 이날 본 영화 추가"} onPress={() => setSelecting(!selecting)} />
      {selecting && <MoviePicker exclude={new Set()} onAdd={select} />}
    </>
  );
}

const coverStore = createCalendarCoverStore(createArchiveStorage);

export function DiaryScreen() {
  const { origin } = useArchive();
  const { session, project } = useAuth();
  const scope = calendarCoverScope(origin, session?.user.id ?? null, project);
  return <Diary key={scope} scope={scope} />;
}

function Diary({ scope }: { scope: string }) {
  const styles = useStyles();
  const uiStyles = useUiStyles();
  const { archive, origin, ready, error, loading, refresh, openMovie } = useArchive();
  const [month, setMonth] = useState(() => seoulDate().slice(0, 7));
  const [selected, setSelected] = useState<string | undefined>();
  const [covers, setCovers] = useState<CalendarCovers>();
  const [coverError, setCoverError] = useState<string>();
  const [pendingCoverSaves, setPendingCoverSaves] = useState(0);
  const [sharing, setSharing] = useState(false);
  const loadedPosters = useRef(new Set<string>());
  const calendar = useRef<React.ComponentRef<typeof View>>(null);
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
  const visible = selected ? logsByDay.get(selected) ?? [] : monthly;

  useEffect(() => {
    let active = true;
    void coverStore.load(scope).then(saved => {
      if (active) setCovers(saved);
    }).catch(() => {
      if (!active) return;
      setCovers({});
      setCoverError("대표 포스터를 불러오지 못해 최근 기록으로 표시해요.");
    });
    return () => { active = false; };
  }, [scope]);

  async function selectCover(day: string, logId: string) {
    setPendingCoverSaves(count => count + 1);
    try {
      const saved = await coverStore.select(scope, day, logId);
      setCovers(saved);
      setCoverError(undefined);
    } catch {
      setCoverError("대표 포스터를 저장하지 못했어요. 다시 선택해 주세요.");
    } finally {
      setPendingCoverSaves(count => count - 1);
    }
  }

  function changeMonth(next: string) {
    setSelected(undefined);
    setMonth(next);
  }

  function getCover(day: string) {
    const entry = coverByDay.get(day);
    return entry && catalog.get(entry.movieId);
  }

  function dayPoster(day: string) {
    const movie = getCover(day);
    if (!movie) return null;
    const count = logsByDay.get(day)?.length ?? 0;
    return (
      <>
        <Poster
          style={styles.dayPoster}
          origin={origin}
          movie={movie}
          onReady={() => loadedPosters.current.add(movie.poster)}
        />
        {count > 1 && <Text style={styles.badge}>+{count - 1}</Text>}
      </>
    );
  }

  async function shareCalendar() {
    if (sharing || pendingCoverSaves > 0) return;
    const pending = Array.from(logsByDay.keys()).some(day => {
      const movie = getCover(day);
      return movie && !loadedPosters.current.has(movie.poster);
    });
    if (pending) {
      Alert.alert("포스터를 불러오고 있어요.", "이미지가 표시되면 다시 시도해 주세요.");
      return;
    }
    setSharing(true);
    try {
      await shareImage(calendar);
    } catch {
      Alert.alert("달력 이미지를 공유하지 못했어요.", "잠시 후 다시 시도해 주세요.");
    } finally {
      setSharing(false);
    }
  }

  return (
    <FlatList
      data={visible}
      keyExtractor={log => log.id}
      style={uiStyles.page}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      onRefresh={refresh}
      refreshing={ready && loading}
      ListHeaderComponent={(
        <View style={styles.header}>
          <View style={uiStyles.between}>
            <Text style={uiStyles.title}>관람일지</Text>
            {ready && covers && (
              <Chip
                label={sharing || pendingCoverSaves > 0 ? "준비 중…" : "달력 공유"}
                onPress={() => void shareCalendar()}
              />
            )}
          </View>
          <View ref={calendar} collapsable={false} style={styles.paper}>
            <View style={uiStyles.between}>
              <Text style={styles.brand}>Moviemo</Text>
              {ready && <Text style={uiStyles.muted}>관람 {monthly.length}회</Text>}
            </View>
            <Calendar
              month={month} onMonth={changeMonth}
              selected={selected} onDay={day => setSelected(selected === day ? undefined : day)}
              posterForDay={dayPoster}
            />
          </View>
          {coverError && <Text accessibilityRole="alert" style={uiStyles.muted}>{coverError}</Text>}
          {(!ready || error) && <LoadNotice error={error} loading={loading} refresh={refresh} />}
          {ready && (
            <>
              <View style={uiStyles.between}>
                <Text style={uiStyles.heading}>{selected ?? "이달의 기록"}</Text>
                {selected && <Chip label="한 달 전체" onPress={() => setSelected(undefined)} />}
              </View>
              {selected
                ? <AddViewing key={selected} day={selected} />
                : <Text style={uiStyles.muted}>날짜를 누르면 그날 본 영화를 추가하거나 확인할 수 있어요.</Text>}
            </>
          )}
        </View>
      )}
      ListEmptyComponent={ready ? <Empty>아직 관람 기록이 없어요.</Empty> : undefined}
      renderItem={({ item }) => {
        const movie = catalog.get(item.movieId);
        if (!movie) return null;
        const entries = logsByDay.get(item.watchedOn) ?? [];
        const isCover = coverByDay.get(item.watchedOn)?.id === item.id;
        return (
          <View>
            <ArchiveRow origin={origin} movie={movie} log={item} onPress={() => openMovie(movie, item)} />
            {covers && entries.length > 1 && (
              <View style={styles.cover}>
                <Chip
                  label={isCover ? "✓ 달력 대표 포스터" : "대표 포스터로 선택"}
                  selected={isCover}
                  onPress={() => void selectCover(item.watchedOn, item.id)}
                />
              </View>
            )}
          </View>
        );
      }}
    />
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  content: { width: "100%", alignSelf: "center", maxWidth: 580, padding: 16, paddingBottom: 54 },
  header: { gap: 16 },
  paper: { backgroundColor: colors.card, borderRadius: 18, padding: 12, gap: 10 },
  brand: { fontSize: 19, fontWeight: "900", color: accent, letterSpacing: -0.9 },
  dayPoster: { width: "100%", height: "100%", aspectRatio: undefined, borderRadius: 5 },
  badge: {
    position: "absolute", top: 0, left: 0, backgroundColor: "#161616d6", color: "#fff",
    fontSize: 10, paddingHorizontal: 4, borderBottomRightRadius: 5,
  },
  cover: { alignItems: "flex-end", paddingVertical: 6 },
}));

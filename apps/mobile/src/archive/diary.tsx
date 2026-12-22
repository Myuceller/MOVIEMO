import { useMemo, useRef, useState } from "react";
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
import { shareImage } from "../share-image";
import { useArchive } from "./context";
import { Calendar } from "./calendar";
import { Action, ArchiveRow, Chip, Empty, LoadNotice, Poster, accent, uiStyles } from "./components";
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

export function DiaryScreen() {
  const { session, openLogin } = useAuth();
  const { archive, origin, ready, error, loading, refresh, openMovie } = useArchive();
  const [month, setMonth] = useState(() => seoulDate().slice(0, 7));
  const [selected, setSelected] = useState<string | undefined>();
  const [covers, setCovers] = useState<Record<string, string>>({});
  const [sharing, setSharing] = useState(false);
  const loadedPosters = useRef(new Set<string>());
  const calendar = useRef<React.ComponentRef<typeof View>>(null);
  const catalog = useMemo(() => new Map(archive.catalog.map(movie => [movie.id, movie])), [archive]);
  const monthly = useMemo(() => archive.logs
    .filter(log => log.watchedOn.startsWith(month + "-"))
    .sort((a, b) => b.watchedOn.localeCompare(a.watchedOn) || b.createdAt.localeCompare(a.createdAt)),
  [archive, month]);
  const logsByDay = useMemo(() => indexLogs(monthly, "watchedOn"), [monthly]);
  const visible = selected ? logsByDay.get(selected) ?? [] : monthly;

  function changeMonth(next: string) {
    setSelected(undefined);
    setMonth(next);
  }

  function getCover(day: string) {
    const logs = logsByDay.get(day);
    if (!logs) return null;
    const entry = logs.find(log => log.id === covers[day]) ?? logs[0];
    return catalog.get(entry.movieId);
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
    if (sharing) return;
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
      onRefresh={session ? refresh : undefined}
      refreshing={ready && loading}
      ListHeaderComponent={(
        <View style={styles.header}>
          <View style={uiStyles.between}>
            <Text style={uiStyles.title}>관람일지</Text>
            {ready && <Chip label={sharing ? "준비 중…" : "달력 공유"} onPress={() => void shareCalendar()} />}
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
          {(!ready || error) && <LoadNotice error={error} loading={loading} refresh={refresh} />}
          {!session && !loading && <Action label="로그인하고 관람일지 시작하기" onPress={openLogin} />}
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
        const isCover = (covers[item.watchedOn] ?? entries[0]?.id) === item.id;
        return (
          <View>
            <ArchiveRow origin={origin} movie={movie} log={item} onPress={() => openMovie(movie, item)} />
            {entries.length > 1 && (
              <View style={styles.cover}>
                <Chip
                  label={isCover ? "✓ 달력 대표 포스터" : "대표 포스터로 선택"}
                  selected={isCover}
                  onPress={() => setCovers(current => ({ ...current, [item.watchedOn]: item.id }))}
                />
              </View>
            )}
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  content: { width: "100%", alignSelf: "center", maxWidth: 580, padding: 16, paddingBottom: 54 },
  header: { gap: 16 },
  paper: { backgroundColor: "#fff", borderRadius: 18, padding: 12, gap: 10 },
  brand: { fontSize: 19, fontWeight: "900", color: accent, letterSpacing: -0.9 },
  dayPoster: { width: "100%", height: "100%", aspectRatio: undefined, borderRadius: 5 },
  badge: {
    position: "absolute", top: 0, left: 0, backgroundColor: "#161616d6", color: "#fff",
    fontSize: 10, paddingHorizontal: 4, borderBottomRightRadius: 5,
  },
  cover: { alignItems: "flex-end", paddingVertical: 6 },
});

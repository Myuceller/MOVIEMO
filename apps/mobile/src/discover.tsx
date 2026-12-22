import { useMemo, useRef, useState } from "react";
import {
  FlatList, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View,
  type NativeScrollEvent, type NativeSyntheticEvent,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useIsFocused } from "@react-navigation/native";
import { MIN_RATED } from "@moviemo/domain/taste-insights";
import { TMDB_MOVIE_GENRES } from "@moviemo/domain";
import type { Movie } from "@moviemo/types";
import { useAuth } from "./auth";
import { useArchive } from "./archive";
import { Chip, LoadNotice, Poster } from "./archive/components";
import { collectionRows, matchesQuery } from "./archive/model";
import { CatalogStatus, Pager, SearchBox, useCatalog } from "./catalog";
import { InteractiveFigure } from "./figure/interactive-figure";
import { useTaste } from "./use-taste";

interface DiscoverProps {
  onSearch: () => void;
  onDetails: (id: string) => void;
  onThemes: () => void;
  onDiary: () => void;
}

const filters = [
  { label: "전체 영화", key: "all" },
  { label: "내가 본 영화", key: "watched" },
  { label: "보고 싶은 영화", key: "saved" },
] as const;
type Filter = typeof filters[number]["key"];

export function DiscoverScreen({ onSearch, onDetails, onThemes, onDiary }: DiscoverProps) {
  const { session, loginVisible, openLogin } = useAuth();
  const { archive, origin, openMovie, toggleWatchlist, loading, dialogVisible, saving, refresh, error } = useArchive();
  const { latest, average, insights, ratedCount } = useTaste();
  const [filter, setFilter] = useState<Filter>("all");
  const isCatalog = filter === "all";
  const catalog = useCatalog(origin, isCatalog);
  const { query, result, update } = catalog;
  const [dragging, setDragging] = useState(false);
  const [figureOnScreen, setFigureOnScreen] = useState(true);
  const focused = useIsFocused();
  const list = useRef<FlatList<Movie>>(null);
  const sectionTop = useRef(0);
  const { width } = useWindowDimensions();
  const size = Math.min(width - 36, 385);
  const columns = width > 640 ? 5 : 3;
  const savedIds = useMemo(() => new Set(archive.watchlist), [archive.watchlist]);
  const ownMovies = useMemo(() => {
    if (isCatalog) return [];
    return collectionRows(archive, "watched", filter === "saved")
      .filter(({ movie, entries }) => matchesQuery(movie, entries, query.term))
      .map(({ movie }) => movie);
  }, [archive, isCatalog, filter, query.term]);
  const totalPages = isCatalog ? result?.data?.pagination.totalPages ?? 0 : Math.ceil(ownMovies.length / 21);
  const data = isCatalog ? result?.data?.data ?? [] : ownMovies.slice((query.page - 1) * 21, query.page * 21);
  const [highlight] = insights;
  const teaser = highlight
    ? highlight.rank?.foot || highlight.sentence
    : "영화 " + Math.max(0, MIN_RATED - ratedCount) + "편에 더 별점을 남기면 취향을 분석해요.";

  function selectFilter(next: Filter) {
    if (!session && next !== "all") {
      openLogin();
      return;
    }
    setFilter(next);
    update({ genreId: undefined, acclaimed: false });
  }

  function handleScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const visible = event.nativeEvent.contentOffset.y < size + 90;
    if (visible !== figureOnScreen) setFigureOnScreen(visible);
  }

  function goToPage(page: number) {
    list.current?.scrollToOffset({ offset: sectionTop.current, animated: false });
    update({ page });
  }

  function selectMovie(movie: Movie) {
    if (session || !/^\d+$/.test(movie.id)) openMovie(movie);
    else onDetails(movie.id);
  }

  return (
    <FlatList
      key={columns} ref={list} data={data} numColumns={columns} keyExtractor={movie => movie.id}
      contentContainerStyle={styles.content} columnWrapperStyle={styles.row}
      keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
      scrollEnabled={!dragging} onScroll={handleScroll} scrollEventThrottle={100}
      onRefresh={session ? () => void refresh() : undefined} refreshing={Boolean(session && loading)}
      removeClippedSubviews={false}
      ListHeaderComponent={
        <View>
          <View style={styles.heroHeading}>
            <View style={styles.flex}>
              <Text style={styles.kicker}>MY MOVIE TASTE</Text>
              <Text style={styles.headline}>{highlight ? "나의 취향 " + insights.length + "가지" : "기록이 쌓이면,\n내 취향이 보여요"}</Text>
            </View>
            <Pressable style={styles.primary} onPress={onSearch} accessibilityRole="button">
              <Text style={styles.primaryText}>＋ 기록</Text>
            </Pressable>
          </View>
          <InteractiveFigure key={size} size={size} active={focused && figureOnScreen && !dialogVisible && !loginVisible} onDrag={setDragging} />
          <Pressable style={styles.feature} onPress={onThemes} accessibilityRole="button">
            <View style={styles.flex}>
              <Text style={styles.featureTitle}>{highlight?.label ?? "나의 취향 분석"}</Text>
              <Text style={styles.featureText}>{teaser}</Text>
            </View>
            <Ionicons name="arrow-forward" color="white" size={22} />
          </Pressable>
          <View style={styles.metrics}>
            <Metric value={String(latest.length)} label="기록한 영화" onPress={onDiary} />
            <Metric value={average?.toFixed(1) ?? "—"} label="평균 별점" onPress={onThemes} />
            <Metric value={String(savedIds.size)} label="보고 싶은 영화" onPress={() => {
              selectFilter("saved");
              if (session) list.current?.scrollToOffset({ offset: sectionTop.current });
            }} />
          </View>
          {error && <LoadNotice error={error} loading={loading} refresh={refresh} />}
          <View style={styles.search} onLayout={event => { sectionTop.current = event.nativeEvent.layout.y; }}>
            <Text style={styles.heading}>다음 장면을 골라볼까요?</Text>
            <SearchBox term={query.term} onChange={term => update({ term, genreId: undefined, acclaimed: false })} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {filters.map(option => <Chip key={option.key} label={option.label} selected={filter === option.key}
                onPress={() => selectFilter(option.key)} />)}
            </ScrollView>
            {isCatalog && !query.term && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                <Chip label="평점 높은 순" selected={query.acclaimed} onPress={() => update({ acclaimed: !query.acclaimed })} />
                {TMDB_MOVIE_GENRES.map(genre => (
                  <Chip key={genre.id} label={genre.name} selected={genre.id === query.genreId}
                    onPress={() => update({ genreId: query.genreId === genre.id ? undefined : genre.id })} />
                ))}
              </ScrollView>
            )}
          </View>
        </View>
      }
      ListEmptyComponent={isCatalog ? <CatalogStatus catalog={catalog} /> : <Text style={styles.muted}>조건에 맞는 영화가 없어요.</Text>}
      renderItem={({ item: movie }) => (
        <View style={{ width: columns === 3 ? "31.5%" : "18%" }}>
          <Pressable accessibilityRole="button" onPress={() => selectMovie(movie)}>
            <Poster movie={movie} origin={origin} style={styles.poster} />
            <Text numberOfLines={2} style={styles.movie}>{movie.title}</Text>
            <Text style={styles.muted}>{movie.year ?? "미정"} · ★ {movie.rating?.toFixed(1) ?? "–"}</Text>
          </Pressable>
          <Pressable style={styles.heart} disabled={saving} accessibilityRole="button"
            accessibilityLabel={movie.title + (savedIds.has(movie.id) ? " 찜 해제" : " 찜하기")}
            onPress={() => void toggleWatchlist(movie)}>
            <Ionicons name={savedIds.has(movie.id) ? "heart" : "heart-outline"} color="#fff" size={19} />
          </Pressable>
        </View>
      )}
      ListFooterComponent={<Pager page={query.page} total={totalPages} onChange={goToPage} />}
    />
  );
}

function Metric({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
  return (
    <Pressable style={styles.metric} onPress={onPress} accessibilityRole="button">
      <Text style={styles.value}>{value}</Text>
      <Text style={styles.muted}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 18, paddingBottom: 24 },
  flex: { flex: 1 },
  heroHeading: { flexDirection: "row", gap: 8, alignItems: "center", marginVertical: 14 },
  kicker: { fontSize: 11, color: "#bd3512", letterSpacing: 1.3, fontWeight: "800", marginBottom: 6 },
  headline: { fontWeight: "900", fontSize: 28, lineHeight: 34, letterSpacing: -1, color: "#171717" },
  primary: { backgroundColor: "#171717", padding: 13, borderRadius: 30 },
  primaryText: { color: "white", fontWeight: "700" },
  feature: { backgroundColor: "#1b1b1b", borderRadius: 18, padding: 18, gap: 9, marginTop: 12, flexDirection: "row", alignItems: "center" },
  featureTitle: { color: "#ff8866", fontSize: 12, fontWeight: "700", marginBottom: 5 },
  featureText: { fontWeight: "700", fontSize: 16, lineHeight: 22, color: "white" },
  metrics: { flexDirection: "row", marginVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: "#ccc" },
  metric: { flex: 1, paddingVertical: 15, gap: 4, alignItems: "center" },
  value: { fontSize: 22, fontWeight: "800", color: "#171717" },
  search: { paddingVertical: 18, gap: 12 },
  chips: { gap: 7 },
  heading: { fontSize: 23, fontWeight: "800", color: "#161616", letterSpacing: -0.9 },
  row: { gap: "2.6%", marginBottom: 20 },
  movie: { color: "#161616", marginTop: 7, marginBottom: 4, fontSize: 14, fontWeight: "700" },
  poster: { width: "100%", aspectRatio: 2 / 3, borderRadius: 12 },
  heart: { position: "absolute", right: 4, top: 5, borderRadius: 22, width: 35, height: 35, backgroundColor: "#0009", justifyContent: "center", alignItems: "center" },
  muted: { fontSize: 12, color: "#626262" },
});

import { createThemedStyles, useAppearance } from "./appearance";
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
import { collectionRows, matchesQuery, seoulDate } from "./archive/model";
import { CatalogStatus, Pager, SearchBox, useCatalog, YearFilter } from "./catalog";
import { InteractiveFigure } from "./figure/interactive-figure";
import { monthlyPreview } from "./discovery-model";
import { useGuide } from "./onboarding";
import { useTaste } from "./use-taste";

interface DiscoverProps {
  onSearch: () => void;
  onThemes: (insightId?: string) => void;
  onDiary: () => void;
}

const filters = [
  { label: "전체 영화", key: "all" },
  { label: "내가 본 영화", key: "watched" },
  { label: "보고 싶은 영화", key: "saved" },
] as const;
type Filter = typeof filters[number]["key"];

export function DiscoverScreen({ onSearch, onThemes, onDiary }: DiscoverProps) {
  const styles = useStyles();
  const { colors } = useAppearance();
  const { loginVisible } = useAuth();
  const { isGuideVisible } = useGuide();
  const {
    archive, origin, openMovie, toggleWatchlist, ready, loading, dialogVisible, saving, refresh, error,
  } = useArchive();
  const { latest, average, insights, ratedCount } = useTaste();
  const [filter, setFilter] = useState<Filter>("all");
  const isCatalog = filter === "all";
  const catalog = useCatalog(origin, isCatalog);
  const { query, result, update } = catalog;
  const [dragging, setDragging] = useState(false);
  const [figureOnScreen, setFigureOnScreen] = useState(true);
  const focused = useIsFocused();
  const isFigureActive = focused && figureOnScreen && !dialogVisible && !loginVisible && !isGuideVisible;
  const list = useRef<FlatList<Movie>>(null);
  const sectionTop = useRef(0);
  const { width } = useWindowDimensions();
  const size = Math.min(width - 36, 385);
  const figureBottom = useRef(size);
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
  const month = seoulDate().slice(0, 7);
  const preview = useMemo(() => monthlyPreview(archive.logs, archive.catalog, month), [archive.logs, archive.catalog, month]);
  const [highlight] = insights;
  const remaining = Math.max(0, MIN_RATED - ratedCount);
  const headline = highlight
    ? `내가 몰랐던 내 취향\n${insights.length}가지를 찾았어요`
    : "기록이 쌓이면,\n내 취향이 보여요";
  const hint = remaining ? `${remaining}편만 더 알려주면 취향을 읽어볼게요` : "내 머릿속이 궁금해요?";

  function selectFilter(next: Filter) {
    if (next === filter) return;
    setFilter(next);
    update({ year: undefined, genreId: undefined, acclaimed: false });
  }

  function showWatchlist() {
    setFilter("saved");
    update({ term: "", year: undefined, genreId: undefined, acclaimed: false });
    list.current?.scrollToOffset({ offset: sectionTop.current });
  }

  function handleScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const visible = event.nativeEvent.contentOffset.y < figureBottom.current;
    if (visible !== figureOnScreen) setFigureOnScreen(visible);
  }

  function goToPage(page: number) {
    list.current?.scrollToOffset({ offset: sectionTop.current, animated: false });
    update({ page });
  }

  return (
    <FlatList
      key={columns} ref={list} data={data} numColumns={columns} keyExtractor={movie => movie.id}
      contentContainerStyle={styles.content} columnWrapperStyle={styles.row}
      keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
      scrollEnabled={!dragging} onScroll={handleScroll} scrollEventThrottle={100}
      onRefresh={refresh} refreshing={ready && loading}
      removeClippedSubviews={false}
      ListHeaderComponent={
        <View>
          <View style={styles.heroHeading}>
            <View style={styles.flex}>
              <Text style={styles.kicker}>{ratedCount ? `${ratedCount}편의 별점으로 분석해요` : "MY MOVIE TASTE"}</Text>
              <Text style={styles.headline}>{headline}</Text>
            </View>
          </View>
          <View onLayout={({ nativeEvent: { layout } }) => {
            figureBottom.current = layout.y + layout.height;
          }}>
            <InteractiveFigure key={size} size={size} active={isFigureActive} onDrag={setDragging} />
            <Pressable style={styles.bubble} onPress={() => remaining ? onSearch() : onThemes()} accessibilityRole="button">
              <Text style={styles.bubbleText}>{hint}</Text>
              <Ionicons name="arrow-forward" color={colors.accent} size={17} />
            </Pressable>
          </View>
          <View style={styles.actions}>
            <Pressable style={styles.primary} onPress={onSearch} accessibilityRole="button">
              <Text style={styles.primaryText}>＋ 영화 기록하기</Text>
            </Pressable>
            <Pressable style={styles.month} onPress={onDiary} accessibilityRole="button">
              <Text style={styles.monthTitle}>{Number(month.slice(5))}월의 장면 · {preview.count}회</Text>
              {preview.posters.length > 0 && (
                <View style={styles.posters}>
                  {preview.posters.map(movie => <Poster key={movie.id} movie={movie} origin={origin} style={styles.thumbnail} />)}
                </View>
              )}
            </Pressable>
          </View>
          {highlight ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}
              snapToInterval={size - 12} decelerationRate="fast">
              {insights.map(item => (
                <Pressable key={item.id} style={[styles.feature, { width: size - 19 }]} onPress={() => onThemes(item.id)} accessibilityRole="button">
                  <View style={styles.flex}>
                    <Text style={styles.featureTitle}>{item.label} · {item.big}</Text>
                    <Text style={styles.featureText}>{item.rank?.foot || item.sentence}</Text>
                  </View>
                  <Ionicons name="arrow-forward" color={colors.accent} size={22} />
                </Pressable>
              ))}
            </ScrollView>
          ) : (
            <Pressable style={styles.feature} onPress={() => onThemes()} accessibilityRole="button">
              <View style={styles.flex}>
                <Text style={styles.featureTitle}>취향 카드 예시 · SF 평균 4.7점</Text>
                <Text style={styles.featureText}>SF 영화에 별점을 더 후하게 줬어요</Text>
              </View>
              <Ionicons name="arrow-forward" color={colors.accent} size={22} />
            </Pressable>
          )}
          <View style={styles.metrics}>
            <Metric value={String(latest.length)} label="기록한 영화" onPress={onDiary} />
            <Metric value={average?.toFixed(1) ?? "—"} label="평균 별점" onPress={() => onThemes()} />
            <Metric value={String(savedIds.size)} label="보고 싶은 영화" onPress={showWatchlist} />
          </View>
          {error && <LoadNotice error={error} loading={loading} refresh={refresh} />}
          <View style={styles.search} onLayout={event => { sectionTop.current = event.nativeEvent.layout.y; }}>
            <Text style={styles.heading}>다음 장면을 골라볼까요?</Text>
            <SearchBox term={query.term} onChange={term => update({ term, acclaimed: false })} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {filters.map(option => <Chip key={option.key} label={option.label} selected={filter === option.key}
                onPress={() => selectFilter(option.key)} />)}
            </ScrollView>
            {isCatalog && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                <YearFilter year={query.year} onChange={year => update({ year })} />
                {!query.term && <Chip label="평점 높은 순" selected={query.acclaimed} onPress={() => update({ acclaimed: !query.acclaimed })} />}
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
          <Pressable accessibilityRole="button" onPress={() => openMovie(movie)}>
            <Poster movie={movie} origin={origin} style={styles.poster} />
            <Text numberOfLines={2} style={styles.movie}>{movie.title}</Text>
            <Text style={styles.muted}>{movie.year ?? "미정"} · ★ {movie.rating?.toFixed(1) ?? "–"}</Text>
          </Pressable>
          <Pressable style={styles.heart} disabled={saving} accessibilityRole="button"
            accessibilityLabel={movie.title + (savedIds.has(movie.id) ? " 찜 해제" : " 찜하기")}
            onPress={() => void toggleWatchlist(movie)}>
            <Ionicons name={savedIds.has(movie.id) ? "heart" : "heart-outline"} color={colors.onAction} size={19} />
          </Pressable>
        </View>
      )}
      ListFooterComponent={<Pager page={query.page} total={totalPages} onChange={goToPage} />}
    />
  );
}

function Metric({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable style={styles.metric} onPress={onPress} accessibilityRole="button">
      <Text style={styles.value}>{value}</Text>
      <Text style={styles.muted}>{label}</Text>
    </Pressable>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  content: { paddingHorizontal: 18, paddingBottom: 24 },
  flex: { flex: 1 },
  heroHeading: { flexDirection: "row", gap: 8, alignItems: "center", marginVertical: 14 },
  kicker: { fontSize: 11, color: colors.accent, letterSpacing: 1.3, fontWeight: "800", marginBottom: 6 },
  headline: { fontWeight: "900", fontSize: 28, lineHeight: 34, letterSpacing: -1, color: colors.text },
  bubble: { position: "absolute", bottom: 14, right: 10, maxWidth: "90%", backgroundColor: colors.card, borderRadius: 24, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, minHeight: 42, flexDirection: "row", alignItems: "center", gap: 6 },
  bubbleText: { color: colors.text, fontWeight: "700", fontSize: 13, flexShrink: 1 },
  actions: { flexDirection: "row", gap: 8, marginTop: 12 },
  primary: { flex: 1, backgroundColor: colors.action, minHeight: 52, alignItems: "center", justifyContent: "center", borderRadius: 28 },
  month: { flex: 1.25, alignItems: "center", justifyContent: "center", flexDirection: "row", flexWrap: "wrap", gap: 6, borderRadius: 28, borderColor: colors.border, borderWidth: 1, padding: 8 },
  monthTitle: { color: colors.text, fontSize: 13, fontWeight: "700" },
  posters: { flexDirection: "row", paddingLeft: 8 },
  thumbnail: { width: 21, height: 31, borderWidth: 1, borderColor: colors.card, marginLeft: -8, borderRadius: 4 },
  primaryText: { color: colors.onAction, fontWeight: "700" },
  feature: { backgroundColor: colors.tint, borderRadius: 18, padding: 18, gap: 9, marginTop: 12, flexDirection: "row", alignItems: "center" },
  featureTitle: { color: colors.accent, fontSize: 12, fontWeight: "700", marginBottom: 5 },
  featureText: { fontWeight: "700", fontSize: 16, lineHeight: 22, color: colors.text },
  metrics: { flexDirection: "row", marginVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  metric: { flex: 1, paddingVertical: 15, gap: 4, alignItems: "center" },
  value: { fontSize: 22, fontWeight: "800", color: colors.text },
  search: { paddingVertical: 18, gap: 12 },
  chips: { gap: 7 },
  heading: { fontSize: 23, fontWeight: "800", color: colors.text, letterSpacing: -0.9 },
  row: { gap: "2.6%", marginBottom: 20 },
  movie: { color: colors.text, marginTop: 7, marginBottom: 4, fontSize: 14, fontWeight: "700" },
  poster: { width: "100%", aspectRatio: 2 / 3, borderRadius: 12 },
  heart: { position: "absolute", right: 4, top: 5, borderRadius: 22, width: 35, height: 35, backgroundColor: colors.action, justifyContent: "center", alignItems: "center" },
  muted: { fontSize: 12, color: colors.muted },
}));

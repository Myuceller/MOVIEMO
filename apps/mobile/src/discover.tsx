import type { TasteCardBounds } from "./taste-deck-layout";
import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { useMemo, useRef, useState, useCallback } from "react";
import {
  FlatList, Pressable, ScrollView, StyleSheet, useWindowDimensions, View,
  type NativeScrollEvent, type NativeSyntheticEvent,
} from "react-native";
import { Text } from "./typography";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useIsFocused } from "@react-navigation/native";
import { TMDB_MOVIE_GENRES } from "@moviemo/domain";
import type { Movie } from "@moviemo/types";
import { createThemedStyles, useAppearance } from "./appearance";
import { useAuth } from "./auth";
import { useArchive } from "./archive";
import { Chip, LoadNotice, Poster, SkeletonBlock } from "./archive/components";
import { averageRating, watchedPageSize } from "./archive/overview";
import { useWatchedPage } from "./archive/watched-page";
import { collectionRows, matchesDiscoveryQuery } from "./archive/model";
import { CatalogStatus, Pager, SearchBox, useCatalog, YearFilter } from "./catalog";
import { DiscoveryHero } from "./discovery-hero";
import { DiscoveryLists } from "./discovery-lists";
import { getCatalogReleaseLabel } from "./discovery-model";
import { GuideTarget, useGuide, useGuideScroll } from "./onboarding";
import { useTaste } from "./use-taste";
import { GuestNotice } from "./workspace-header";

interface DiscoverProps {
  obscured?: boolean;
  accountName?: string;
  onSearch: () => void;
  onThemes: () => void;
  onTaste: (insightId?: string, card?: TasteCardBounds) => void;
  onDiary: () => void;
  onBrowseLists: (discoveryId?: string) => void;
}

const pageInset = 17;
const columnGap = 14;

function getColumnCount(width: number) {
  if (width > 900) return 5;
  if (width > 640) return 4;
  return 2;
}

const filters = [
  { label: defineMessage("전체 영화"), key: "all" },
  { label: defineMessage("내가 본 영화"), key: "watched" },
  { label: defineMessage("보고 싶은 영화"), key: "saved" },
] as const;
type Filter = typeof filters[number]["key"];

export function DiscoverScreen({ obscured, accountName, onSearch, onThemes, onTaste, onDiary, onBrowseLists }: DiscoverProps) {
  const { t, locale } = useI18n();
  const styles = useStyles();
  const { loginVisible, session } = useAuth();
  const { isGuideVisible } = useGuide();
  const [filter, setFilter] = useState<Filter>("all");
  const { archive, origin, ready, overview, requireFullArchive, loading, dialogVisible, refresh, error } =
    useArchive(filter === "saved" ? "full" : "current");
  const fullName = session?.user.user_metadata?.full_name;
  const archiveName = accountName || (typeof fullName === "string" && fullName) || t("나의 계정");
  const taste = useTaste();
  const { latest } = taste;
  const average = useMemo(() => overview ? averageRating(overview.watchedRatings) : taste.average, [overview, taste.average]);
  const isCatalog = filter === "all";
  const catalog = useCatalog(origin, isCatalog);
  const { query, result, update } = catalog;
  const [dragging, setDragging] = useState(false);
  const [figureOnScreen, setFigureOnScreen] = useState(true);
  const focused = useIsFocused();
  const isFigureActive = focused && !obscured && figureOnScreen && !dialogVisible && !loginVisible && !isGuideVisible;
  const list = useRef<FlatList<Movie>>(null);
  const scrollToGuide = useCallback((y: number) => {
    list.current?.scrollToOffset({ offset: Math.max(0, y - 80), animated: false });
  }, []);
  const guide = useGuideScroll("discover", scrollToGuide);
  const [noticeHeight, setNoticeHeight] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);
  const sectionTop = useRef(0);
  const { width, height } = useWindowDimensions();
  const [listsApproached, setListsApproached] = useState(height >= 940);
  const contentWidth = width - pageInset * 2;
  const figureBottom = useRef(650);
  const columns = getColumnCount(width);
  const cardWidth = (contentWidth - columnGap * (columns - 1)) / columns;
  const savedIds = useMemo(() => new Set(archive.watchlist), [archive.watchlist]);
  const watchedRatings = useMemo(() => overview ? new Map(overview.watchedRatings)
    : new Map(latest.map(log => [log.movieId, log.rating])), [overview, latest]);
  const remoteWatched = filter === "watched" ? overview : undefined;
  const watched = useWatchedPage({
    origin, overview: remoteWatched, token: session?.access_token, requireFullArchive,
    page: query.page, term: query.term,
  });
  const ownMovies = useMemo(() => {
    if (isCatalog || !ready) return [];
    if (filter === "watched" && session && !session.user.is_anonymous) {
      // /archive/watched와 같이 저장된 영화 순서를 쓴다. 관람일로 정렬하면 탭 전환 시 페이지가 바뀐다.
      return archive.catalog.filter(movie => watchedRatings.has(movie.id) && matchesDiscoveryQuery(movie, query.term));
    }
    return collectionRows(archive, "watched", filter === "saved")
      .filter(({ movie }) => matchesDiscoveryQuery(movie, query.term))
      .map(({ movie }) => movie);
  }, [archive, isCatalog, ready, filter, query.term, session, watchedRatings]);
  function getMoviePage() {
    if (isCatalog) {
      const pagination = result?.data?.pagination;
      return {
        movieCount: pagination?.totalResults,
        totalPages: pagination?.totalPages ?? 0,
        page: query.page,
        data: result?.data?.data ?? [],
        pending: !result,
      };
    }
    if (remoteWatched) {
      const movieCount = watched.result?.totalResults;
      return {
        movieCount,
        totalPages: Math.ceil((movieCount ?? 0) / watchedPageSize),
        page: watched.result?.page ?? query.page,
        data: watched.result?.movies ?? [],
        pending: watched.result === undefined,
      };
    }
    const totalPages = Math.ceil(ownMovies.length / watchedPageSize);
    const page = Math.min(query.page, Math.max(1, totalPages));
    return {
      movieCount: ready ? ownMovies.length : undefined,
      totalPages,
      page,
      data: ownMovies.slice((page - 1) * watchedPageSize, page * watchedPageSize),
      pending: !ready && !error,
    };
  }
  const { movieCount, totalPages, page, data, pending } = getMoviePage();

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
    const { contentOffset, layoutMeasurement } = event.nativeEvent;
    const visible = contentOffset.y < figureBottom.current + noticeHeight;
    if (visible !== figureOnScreen) setFigureOnScreen(visible);
    if (!listsApproached && contentOffset.y + layoutMeasurement.height >= figureBottom.current + noticeHeight) {
      setListsApproached(true);
    }
  }

  function goToPage(page: number) {
    list.current?.scrollToOffset({ offset: sectionTop.current, animated: false });
    update({ page });
  }

  function renderEmptyList() {
    if (pending) {
      return (
        <View accessible accessibilityLabel={t("영화 목록 불러오는 중")} style={[styles.row, { flexDirection: "row" }]}>
          {Array.from({ length: columns }, (_, column) => (
            <View key={column} style={{ width: cardWidth, gap: 8 }}>
              <SkeletonBlock style={styles.poster} />
              <SkeletonBlock style={{ width: "76%", height: 18 }} />
              <SkeletonBlock style={{ width: "55%", height: 14 }} />
            </View>
          ))}
        </View>
      );
    }
    if (isCatalog) return <CatalogStatus catalog={catalog} />;
    if (remoteWatched && watched.result === null) {
      return <Chip label={t("본 영화 다시 불러오기")} onPress={watched.retry} />;
    }
    if (error) return undefined;
    return <Text style={styles.muted}>{t("조건에 맞는 영화가 없어요.")}</Text>;
  }

  return (
    <FlatList
      key={columns} ref={list} data={data} numColumns={columns} keyExtractor={movie => movie.id}
      onLayout={event => setViewportHeight(event.nativeEvent.layout.height)}
      contentContainerStyle={styles.content} columnWrapperStyle={styles.row}
      keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
      scrollEnabled={!dragging && !guide.isScrollLocked} onScroll={handleScroll} scrollEventThrottle={100}
      onRefresh={refresh} refreshing={Boolean(ready || overview) && loading && !dialogVisible}
      removeClippedSubviews={false}
      ListHeaderComponent={
        <View>
          <View style={styles.notice} onLayout={event => setNoticeHeight(event.nativeEvent.layout.height)}>
            <GuestNotice />
          </View>
          <DiscoveryHero
            availableHeight={viewportHeight - noticeHeight}
            width={contentWidth} taste={taste} active={isFigureActive} onDrag={setDragging}
            onSearch={onSearch} onDiary={onDiary} onTaste={onTaste}
            onFigureLayout={bottom => { figureBottom.current = bottom; }}
          />
          <View style={styles.metrics} onLayout={guide.onTargetLayout}>
            <GuideTarget step="discover" style={StyleSheet.absoluteFill} />
            <View style={styles.byline}>
              <View style={styles.dot} />
              <Text style={styles.archiveName} numberOfLines={1}>{archiveName}’s ARCHIVE</Text>
            </View>
            <View style={styles.stats}>
              <Metric value={String(watchedRatings.size).padStart(2, "0")} label={t("기록한 영화")} onPress={onDiary} />
              <Metric accent value={average?.toFixed(1) ?? "—"} label={t("나의 평균 별점")} onPress={() => onThemes()} />
              <Metric value={String(savedIds.size).padStart(2, "0")} label={t("보고 싶은 영화")} onPress={showWatchlist} />
            </View>
          </View>
          {error && <LoadNotice error={error} loading={loading} refresh={refresh} />}
          <DiscoveryLists enabled={listsApproached && focused} onBrowseLists={onBrowseLists} />
          <View style={styles.search} onLayout={event => { sectionTop.current = event.nativeEvent.layout.y; }}>
            <View>
              <Text style={styles.eyebrow}>01 / FIND YOUR NEXT SCENE</Text>
              <Text style={styles.heading} accessibilityRole="header">{t("다음 장면을 골라볼까요?")}{"  "}
                <Text style={styles.count}>({movieCount?.toLocaleString(locale) ?? "—"})</Text>
              </Text>
            </View>
            <SearchBox term={query.term} onChange={term => update({ term, acclaimed: false })} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={styles.notice}>
              {filters.map(option => {
                const selected = filter === option.key;
                return (
                  <Pressable key={option.key} accessibilityRole="button" accessibilityState={{ selected }}
                    style={[styles.chip, selected && styles.selected]} onPress={() => selectFilter(option.key)}>
                    <Text style={[styles.chipLabel, selected && styles.selectedLabel]}>{t(option.label)}</Text>
                    {option.key !== "all" && (
                      <Text style={[styles.chipCount, selected && styles.selectedCount]}>
                        {option.key === "watched" ? watchedRatings.size : savedIds.size}
                      </Text>
                    )}
                  </Pressable>
                );
              })}
            </ScrollView>
            {isCatalog && <CatalogFilters catalog={catalog} />}
          </View>
        </View>
      }
      ListEmptyComponent={renderEmptyList()}
      renderItem={({ item: movie }) => (
        <MovieTile movie={movie} width={cardWidth} saved={savedIds.has(movie.id)} rating={watchedRatings.get(movie.id)} />
      )}
      ListFooterComponent={<Pager page={page} total={totalPages} onChange={goToPage} />}
    />
  );
}

function CatalogFilters({ catalog: { query, update } }: { catalog: ReturnType<typeof useCatalog> }) {
  const { locale, region, t } = useI18n();
  const styles = useStyles();
  const { colors } = useAppearance();
  const [expanded, setExpanded] = useState(false);
  const genre = TMDB_MOVIE_GENRES.find(item => item.id === query.genreId);
  const title = query.term.trim() ? t("검색 결과") : getCatalogReleaseLabel(region, locale);
  const labels = [title, query.year, genre && t(genre.name)];
  if (!query.term.trim()) labels.push(query.acclaimed ? t("평점 높은 순") : t("TMDB 인기순"));
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} accessibilityLabel={t("영화 필터")}
        style={styles.ordering} onPress={() => setExpanded(!expanded)}>
        <Text style={styles.muted}>{labels.filter(Boolean).join(" · ")}</Text>
        <Ionicons name={expanded ? "chevron-up" : "options-outline"} size={19} color={colors.muted} />
      </Pressable>
      {expanded && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={styles.notice}>
          <YearFilter year={query.year} onChange={year => update({ year })} />
          {!query.term && <Chip label={t("평점 높은 순")} selected={query.acclaimed} onPress={() => update({ acclaimed: !query.acclaimed })} />}
          {TMDB_MOVIE_GENRES.map(genre => (
            <Chip key={genre.id} label={t(genre.name)} selected={genre.id === query.genreId}
              onPress={() => update({ genreId: query.genreId === genre.id ? undefined : genre.id })} />
          ))}
        </ScrollView>
      )}
    </View>
  );
}

interface MovieTileProps {
  movie: Movie;
  width: number;
  saved: boolean;
  rating: number | null | undefined;
}

function MovieTile({ movie, width, saved, rating }: MovieTileProps) {
  const { t } = useI18n();
  const styles = useStyles();
  const { colors } = useAppearance();
  const { openMovie, origin, toggleWatchlist, saving } = useArchive();
  const director = "director" in movie && typeof movie.director === "string" ? movie.director : "";
  const detail = director || movie.genres.map(genre => t(genre)).join(" / ");
  return (
    <View style={{ width }}>
      <Pressable accessibilityRole="button" accessibilityLabel={t("{title} 기록 열기", { title: movie.title })} onPress={() => openMovie(movie)}>
        <View>
          <Poster movie={movie} origin={origin} style={styles.poster} />
          {rating !== undefined && (
            <View style={styles.watched}>
              <Text style={styles.watchedText}>{t("기록함")}</Text>
              {rating !== null && <Text style={[styles.watchedText, styles.rating]}>★ {rating.toFixed(1)}</Text>}
            </View>
          )}
        </View>
        <Text numberOfLines={1} style={styles.movie}>{movie.title}</Text>
        <Text numberOfLines={1} style={styles.muted}>{movie.year ?? t("개봉일 미정")}{detail && " · " + detail}</Text>
      </Pressable>
      <Pressable style={[styles.bookmark, saved && styles.saved, { top: width * 1.5 + 5 }]} hitSlop={4}
        disabled={saving} accessibilityRole="button" accessibilityState={{ selected: saved, disabled: saving }}
        accessibilityLabel={saved
          ? t("{title} 보고 싶은 영화에서 빼기", { title: movie.title })
          : t("{title} 보고 싶은 영화에 저장", { title: movie.title })}
        onPress={() => void toggleWatchlist(movie)}>
        <Ionicons name={saved ? "bookmark" : "bookmark-outline"} color={saved ? colors.accent : colors.secondary} size={18} />
      </Pressable>
    </View>
  );
}

function Metric({ label, value, onPress, accent }: { label: string; value: string; onPress: () => void; accent?: boolean }) {
  const styles = useStyles();
  return (
    <Pressable style={styles.metric} onPress={onPress} accessibilityRole="button">
      <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.value, accent && styles.highlight]}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  content: { paddingHorizontal: pageInset, paddingBottom: 108 },
  notice: { marginHorizontal: -pageInset },
  metrics: {
    marginTop: 22, paddingTop: 20, paddingBottom: 18, borderTopWidth: 2, borderTopColor: colors.text,
    borderBottomWidth: 1, borderBottomColor: colors.border, gap: 12,
  },
  byline: { flexDirection: "row", gap: 8, alignItems: "center" },
  dot: { height: 7, width: 7, borderRadius: 4, backgroundColor: colors.accent },
  archiveName: { fontSize: 15, fontWeight: "700", letterSpacing: 0.8, color: colors.text, flexShrink: 1 },
  stats: { flexDirection: "row", gap: 10 },
  metric: { flex: 1, gap: 7 },
  value: { fontSize: 36, fontWeight: "800", letterSpacing: -2, color: colors.text },
  highlight: { color: colors.accent },
  label: { fontSize: 14, color: colors.secondary },
  search: { paddingTop: 38, paddingBottom: 12, gap: 14 },
  eyebrow: { color: colors.muted, fontSize: 13, fontWeight: "600", letterSpacing: 1, marginBottom: 7 },
  heading: { fontSize: 23, fontWeight: "800", color: colors.text, letterSpacing: -0.9 },
  count: { color: colors.muted, fontSize: 16, fontWeight: "500", letterSpacing: 0 },
  chips: { gap: 8, paddingHorizontal: pageInset },
  chip: {
    minHeight: 40, paddingHorizontal: 16, borderRadius: 24, flexDirection: "row", alignItems: "center",
    backgroundColor: colors.subtle, gap: 7,
  },
  chipLabel: { fontWeight: "600", fontSize: 15, color: colors.secondary },
  chipCount: {
    fontSize: 13, fontWeight: "700", color: colors.muted, minWidth: 22, lineHeight: 22, paddingHorizontal: 6,
    backgroundColor: colors.card, borderRadius: 11, textAlign: "center", overflow: "hidden",
  },
  selected: { backgroundColor: colors.action },
  selectedLabel: { color: colors.onAction },
  selectedCount: { color: colors.onAction, backgroundColor: colors.onAction + "26" },
  ordering: { flexDirection: "row", justifyContent: "space-between", minHeight: 44, alignItems: "center", gap: 6 },
  muted: { fontSize: 14, color: colors.muted, flexShrink: 1 },
  row: { gap: columnGap, marginBottom: 24 },
  movie: { color: colors.text, marginTop: 12, marginBottom: 9, paddingRight: 40, fontSize: 17, lineHeight: 22, fontWeight: "600" },
  poster: { width: "100%", aspectRatio: 2 / 3, borderRadius: 9 },
  watched: {
    position: "absolute", bottom: 8, left: 8, flexDirection: "row", gap: 5, paddingVertical: 5, paddingHorizontal: 10,
    borderRadius: 20, backgroundColor: "#ffffffed",
  },
  watchedText: { color: "#111111", fontWeight: "800", fontSize: 13 },
  rating: { color: "#a13013" },
  bookmark: {
    position: "absolute", right: 0, borderRadius: 18, width: 36, height: 36,
    backgroundColor: colors.subtle, justifyContent: "center", alignItems: "center",
  },
  saved: { backgroundColor: colors.tint },
}));

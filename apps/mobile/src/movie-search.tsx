import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useState } from "react";
import Feather from "@expo/vector-icons/Feather";
import {
  Keyboard,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { Text, TextInput } from "./typography";
import { useAuth } from "./auth";
import { createThemedStyles, useAppearance } from "./appearance";
import { socialViewer } from "./social/model";
import { Poster, SkeletonBlock } from "./archive/components";
import { useSocialRefresh } from "./social/requests";
import { MemberSearch, SearchPlaceholders } from "./member-search";
import { loadMovies } from "./movie-data";
import { GuideTarget } from "./onboarding";
import type { Movie, MovieListResponse } from "@moviemo/types";

type FilmsPageProps = {
  initialMoviesOnly?: boolean;
  baseUrl: string;
  query: string;
  page: number;
  onSearch: (query: string) => void;
  onPage: (page: number) => void;
  onRecord: (movie: Movie) => void;
  onDetails: (id: string) => void;
  onProfile?: (id: string) => void;
};

type CatalogState =
  | { status: "loading" }
  | { status: "error"; key: string; message: string }
  | { status: "ready"; key: string; result: MovieListResponse };

export function FilmsPage({
  baseUrl, query, page, onSearch, onPage, onDetails, onRecord, onProfile, initialMoviesOnly,
}: FilmsPageProps) {
  const { locale, region, t } = useI18n();
  const styles = useStyles();
  const { colors } = useAppearance();
  const { session } = useAuth();
  const { revision: socialRevision } = useSocialRefresh();
  const [moviesOnly, setMoviesOnly] = useState(initialMoviesOnly ?? false);
  const { token } = socialViewer(session);
  const unified = !!token && !moviesOnly && !!query && query.length <= 60 && page === 1;
  const { width, height } = useWindowDimensions();
  const isWide = width > 760;
  const [searchInput, setSearchInput] = useState(query);
  const [attempt, setAttempt] = useState(0);
  const requestKey = JSON.stringify([baseUrl, query, page, region, locale]);
  const [response, setResponse] = useState<CatalogState>({ status: "loading" });
  const catalog: CatalogState = response.status === "loading" || response.key === requestKey
    ? response
    : { status: "loading" };
  const pendingQuery = searchInput.trim();
  const waiting = pendingQuery !== query;

  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => {
      setMoviesOnly(false);
      setResponse({ status: "loading" });
      onSearch(pendingQuery);
    }, 350);
    return () => clearTimeout(timer);
  }, [pendingQuery, waiting, onSearch]);

  useEffect(() => {
    if (unified || waiting) return;
    const request = new AbortController();
    const { signal } = request;

    async function loadPage() {
      try {
        const result = await loadMovies({ baseUrl, query, page, scope: "korea", signal });
        if (!signal.aborted) {
          setResponse({ status: "ready", key: requestKey, result });
        }
      } catch (error) {
        if (signal.aborted) {
          return;
        }
        const message = error instanceof Error && error.name === "Error"
          ? error.message
          : t("영화를 불러오지 못했어요. 연결 상태를 확인해 주세요.");
        setResponse({ status: "error", key: requestKey, message });
      }
    }

    void loadPage();
    return () => request.abort();
  }, [baseUrl, query, page, attempt, unified, waiting, requestKey, t]);

  function handleRetry() {
    setResponse({ status: "loading" });
    setAttempt((previousAttempt) => previousAttempt + 1);
  }

  function handleSearch() {
    Keyboard.dismiss();
    const nextQuery = searchInput.trim();
    setMoviesOnly(false);
    if (nextQuery === query && page === 1) {
      handleRetry();
      return;
    }
    setResponse({ status: "loading" });
    onSearch(nextQuery);
  }

  return (
    <View style={[styles.page, isWide && styles.widePage, { minHeight: height / 2 }]}>
      <View style={styles.form}>
        <Feather name="search" size={18} color={colors.muted} />
        <TextInput
          accessibilityLabel={token ? t("영화, 인물, 유저 검색") : t("영화 검색")}
          style={styles.input}
          placeholder={token ? t("영화, 인물, 유저 검색") : t("영화 제목 검색")}
          placeholderTextColor={colors.muted}
          value={searchInput}
          maxLength={100}
          returnKeyType="search"
          clearButtonMode="while-editing"
          onChangeText={setSearchInput}
          onSubmitEditing={handleSearch}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("검색")}
          onPress={handleSearch}
          style={({ pressed }) => [styles.searchButton, pressed && styles.pressed]}
        >
          <Feather name="arrow-right" size={19} color={colors.onAction} />
        </Pressable>
      </View>
      {!waiting && !query && !unified && <Text accessibilityRole="header" style={styles.title}>{t("다음 장면을 골라볼까요?")}</Text>}
      {!waiting && unified && token && (
        <MemberSearch key={JSON.stringify([socialRevision, attempt, query])} origin={baseUrl} query={query} token={token}
          onRecord={onRecord} onDetails={onDetails} onProfile={onProfile} onMovieSearch={() => setMoviesOnly(true)} />
      )}
      {!waiting && token && query.length > 60 && <Text style={styles.message}>{t("60자가 넘는 검색어는 영화만 검색해요.")}</Text>}
      {waiting && token && !!pendingQuery && pendingQuery.length <= 60 ? <SearchPlaceholders />
        : (waiting || (!unified && catalog.status === "loading")) && (
          <View style={[styles.grid, isWide && styles.wideGrid]} accessible accessibilityLabel={t("영화 목록 불러오는 중")}>
            {Array.from({ length: width > 1000 ? 10 : isWide ? 8 : 4 }, (_, index) => (
              <View key={index} style={[styles.card, isWide && styles.wideCard, width > 1000 && styles.largeCard]}>
                <SkeletonBlock style={styles.poster} />
                <SkeletonBlock style={{ marginTop: 12, marginBottom: 5, height: 23, width: "76%" }} />
                <SkeletonBlock style={{ height: 16, width: "60%" }} />
              </View>
            ))}
          </View>
        )}
      {!waiting && !unified && catalog.status === "error" && (
        <View style={styles.error}>
          <Text accessibilityRole="alert" style={styles.message}>{catalog.message}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={handleRetry}
            style={({ pressed }) => [styles.pageLink, pressed && styles.pressed]}
          >
            <Text style={styles.pageLabel}>{t("다시 시도")}</Text>
          </Pressable>
        </View>
      )}
      {!waiting && !unified && catalog.status === "ready" && (
        <>
          <MovieGrid origin={baseUrl} movies={catalog.result.data} onRecord={onRecord} />
          <View style={styles.pagination} accessibilityLabel={t("영화 목록 페이지")}>
            {page > 1 && (
              <Pressable
                accessibilityRole="link"
                onPress={() => onPage(page - 1)}
                style={({ pressed }) => [styles.pageLink, pressed && styles.pressed]}
              >
                <Text style={styles.pageLabel}>{t("이전 페이지")}</Text>
              </Pressable>
            )}
            <Text style={styles.pageLabel}>
              {page} / {Math.max(1, catalog.result.pagination.totalPages)}
            </Text>
            {page < catalog.result.pagination.totalPages && (
              <Pressable
                accessibilityRole="link"
                onPress={() => onPage(page + 1)}
                style={({ pressed }) => [styles.pageLink, pressed && styles.pressed]}
              >
                <Text style={styles.pageLabel}>{t("다음 페이지")}</Text>
              </Pressable>
            )}
          </View>
        </>
      )}
    </View>
  );
}

type MovieGridProps = {
  origin: string;
  movies: Movie[];
  onRecord: FilmsPageProps["onRecord"];
};

function MovieGrid({ movies, onRecord, origin }: MovieGridProps) {
  const { t } = useI18n();
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const isWide = width > 760;
  if (movies.length === 0) {
    return (
      <Text accessibilityLiveRegion="polite" style={[styles.message, styles.empty]}>
        {t("검색 결과가 없어요. 다른 영화 제목을 입력해 보세요.")}</Text>
    );
  }

  return (
    <View style={[styles.grid, isWide && styles.wideGrid]}>
      {movies.map((movie, index) => (
        <Pressable
          key={movie.id}
          accessibilityRole="link"
          onPress={() => onRecord(movie)}
          style={({ pressed }) => [
            styles.card,
            isWide && styles.wideCard,
            width > 1000 && styles.largeCard,
            pressed && styles.pressed,
          ]}
        >
          {index === 0 ? (
            <GuideTarget step="poster">
              <Poster movie={movie} origin={origin} style={styles.poster} />
            </GuideTarget>
          ) : <Poster movie={movie} origin={origin} style={styles.poster} />}
          <Text style={[styles.movieTitle, isWide && styles.wideMovieTitle]}>
            {movie.title}
          </Text>
          <Text style={styles.metadata}>
            {movie.year ?? t("개봉일 미정")} · {movie.genres.map(genre => t(genre)).join(" / ")}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  page: {
    width: "100%",
    maxWidth: 1200,
    alignSelf: "center",
    paddingHorizontal: 17,
    marginTop: 12,
    marginBottom: 42,
  },
  widePage: { marginTop: 28 },
  title: {
    marginBottom: 18, color: colors.text, fontSize: 24, lineHeight: 32,
    fontWeight: "800", letterSpacing: -1.1,
  },
  form: {
    flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 24, minHeight: 48,
    borderRadius: 14, backgroundColor: colors.subtle, paddingLeft: 14, paddingRight: 5,
  },
  input: {
    flex: 1, minWidth: 0, minHeight: 44, padding: 0, color: colors.text, fontSize: 15,
  },
  searchButton: {
    width: 38, height: 38, borderRadius: 20, justifyContent: "center",
    alignItems: "center", backgroundColor: colors.action,
  },
  pressed: { opacity: 0.65 },
  error: { alignItems: "center", gap: 16, paddingVertical: 30 },
  message: { color: colors.muted, fontSize: 16, lineHeight: 24, textAlign: "center" },
  empty: { paddingVertical: 60 },
  grid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -7, rowGap: 25 },
  wideGrid: { marginHorizontal: -10, rowGap: 30 },
  card: { width: "50%", paddingHorizontal: 7 },
  wideCard: { width: "25%", paddingHorizontal: 10 },
  largeCard: { width: "20%" },
  poster: { width: "100%", aspectRatio: 2 / 3, borderRadius: 12, backgroundColor: colors.subtle },
  movieTitle: {
    marginTop: 12,
    marginBottom: 5,
    color: colors.text,
    fontSize: 15,
    lineHeight: 23,
    fontWeight: "700",
    letterSpacing: -0.3,
  },
  wideMovieTitle: { fontSize: 16, lineHeight: 24 },
  metadata: { color: colors.muted, fontSize: 12, lineHeight: 16 },
  pagination: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    marginVertical: 40,
  },
  pageLink: {
    paddingVertical: 12,
    paddingHorizontal: 15,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 99,
  },
  pageLabel: { color: colors.text, fontSize: 15 },
}));

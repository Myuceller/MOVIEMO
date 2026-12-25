import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useAuth } from "./auth";
import { createThemedStyles, useAppearance } from "./appearance";
import { Poster } from "./archive/components";
import { useSocialRefresh } from "./social/requests";
import { MemberSearch } from "./member-search";
import { loadMovies } from "./movie-data";
import type { Movie, MovieListResponse } from "@moviemo/types";

type FilmsPageProps = {
  baseUrl: string;
  query: string;
  page: number;
  onSearch: (query: string) => void;
  onPage: (page: number) => void;
  onDetails: (id: string) => void;
  onProfile?: (id: string) => void;
};

type CatalogState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; result: MovieListResponse };

export function FilmsPage({ baseUrl, query, page, onSearch, onPage, onDetails, onProfile }: FilmsPageProps) {
  const styles = useStyles();
  const { colors } = useAppearance();
  const { session } = useAuth();
  const { revision: socialRevision } = useSocialRefresh();
  const [moviesOnly, setMoviesOnly] = useState(false);
  const token = session && !session.user.is_anonymous ? session.access_token : undefined;
  const unified = !!token && !moviesOnly && !!query && query.length <= 60 && page === 1;
  const { width, height } = useWindowDimensions();
  const isWide = width > 760;
  const [searchInput, setSearchInput] = useState(query);
  const [attempt, setAttempt] = useState(0);
  const [catalog, setCatalog] = useState<CatalogState>({ status: "loading" });

  useEffect(() => {
    if (unified) return;
    const request = new AbortController();
    const { signal } = request;

    async function loadPage() {
      try {
        const result = await loadMovies({ baseUrl, query, page, scope: "korea", signal });
        if (!signal.aborted) {
          setCatalog({ status: "ready", result });
        }
      } catch (error) {
        if (signal.aborted) {
          return;
        }
        const message = error instanceof Error && error.name === "Error"
          ? error.message
          : "영화를 불러오지 못했어요. 연결 상태를 확인해 주세요.";
        setCatalog({ status: "error", message });
      }
    }

    void loadPage();
    return () => request.abort();
  }, [baseUrl, query, page, attempt, unified]);

  function handleRetry() {
    setCatalog({ status: "loading" });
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
    onSearch(nextQuery);
  }

  return (
    <View style={[styles.page, isWide && styles.widePage, { minHeight: height / 2 }]}>
      <Text style={styles.eyebrow}>MOVIEMO</Text>
      <Text accessibilityRole="header" style={[styles.title, isWide && styles.wideTitle]}>
        {query ? `‘${query}’ 검색 결과` : "다음 장면을 골라볼까요?"}
      </Text>
      <Text style={styles.intro}>
        {token ? "영화, 인물, 유저를 한 번에 찾아보세요." : "영화를 찾아보고 나만의 별점과 감상을 기록하세요."}
      </Text>
      <View style={styles.form}>
        <TextInput
          accessibilityLabel={token ? "영화, 인물, 유저 검색" : "영화 검색"}
          style={styles.input}
          placeholder={token ? "영화, 인물, 유저 검색" : "영화 제목 검색"}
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
          onPress={handleSearch}
          style={({ pressed }) => [styles.searchButton, pressed && styles.pressed]}
        >
          <Text style={styles.searchLabel}>검색</Text>
        </Pressable>
      </View>
      {unified && token && (
        <MemberSearch key={socialRevision + "/" + attempt} origin={baseUrl} query={query} token={token}
          onDetails={onDetails} onProfile={onProfile} onMovieSearch={() => setMoviesOnly(true)} />
      )}
      {token && query.length > 60 && <Text style={styles.message}>60자가 넘는 검색어는 영화만 검색해요.</Text>}
      {!unified && catalog.status === "loading" && (
        <ActivityIndicator accessibilityLabel="영화 목록 불러오는 중" color={colors.accent} />
      )}
      {!unified && catalog.status === "error" && (
        <View style={styles.error}>
          <Text accessibilityRole="alert" style={styles.message}>{catalog.message}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={handleRetry}
            style={({ pressed }) => [styles.pageLink, pressed && styles.pressed]}
          >
            <Text style={styles.pageLabel}>다시 시도</Text>
          </Pressable>
        </View>
      )}
      {!unified && catalog.status === "ready" && (
        <>
          <MovieGrid origin={baseUrl} movies={catalog.result.data} onDetails={onDetails} />
          <View style={styles.pagination} accessibilityLabel="영화 목록 페이지">
            {page > 1 && (
              <Pressable
                accessibilityRole="link"
                onPress={() => onPage(page - 1)}
                style={({ pressed }) => [styles.pageLink, pressed && styles.pressed]}
              >
                <Text style={styles.pageLabel}>이전 페이지</Text>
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
                <Text style={styles.pageLabel}>다음 페이지</Text>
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
  onDetails: FilmsPageProps["onDetails"];
};

function MovieGrid({ movies, onDetails, origin }: MovieGridProps) {
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const isWide = width > 760;
  if (movies.length === 0) {
    return (
      <Text accessibilityLiveRegion="polite" style={[styles.message, styles.empty]}>
        검색 결과가 없어요. 다른 영화 제목을 입력해 보세요.
      </Text>
    );
  }

  return (
    <View style={[styles.grid, isWide && styles.wideGrid]}>
      {movies.map((movie) => (
        <Pressable
          key={movie.id}
          accessibilityRole="link"
          onPress={() => onDetails(movie.id)}
          style={({ pressed }) => [
            styles.card,
            isWide && styles.wideCard,
            width > 1000 && styles.largeCard,
            pressed && styles.pressed,
          ]}
        >
          <Poster movie={movie} origin={origin} style={styles.poster} />
          <Text style={[styles.movieTitle, isWide && styles.wideMovieTitle]}>
            {movie.title}
          </Text>
          <Text style={styles.metadata}>
            {movie.year ?? "개봉일 미정"} · {movie.genres.join(" / ")}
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
    paddingHorizontal: 24,
    marginTop: 35,
    marginBottom: 54,
  },
  widePage: { marginTop: 54 },
  eyebrow: { color: colors.muted, fontSize: 11, lineHeight: 20, fontWeight: "700", letterSpacing: 1.5 },
  title: {
    marginVertical: 23,
    color: colors.text,
    fontSize: 34,
    lineHeight: 41,
    fontWeight: "700",
    letterSpacing: -2,
  },
  wideTitle: { fontSize: 44, lineHeight: 53, marginVertical: 30 },
  intro: { color: colors.muted, fontSize: 16, lineHeight: 29 },
  form: { flexDirection: "row", gap: 12, marginVertical: 30 },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 52,
    padding: 15,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    color: colors.text,
    fontSize: 16,
  },
  searchButton: {
    justifyContent: "center",
    paddingHorizontal: 24,
    backgroundColor: colors.action,
    borderRadius: 14,
  },
  searchLabel: { color: colors.onAction, fontSize: 16 },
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

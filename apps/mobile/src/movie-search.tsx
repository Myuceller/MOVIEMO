import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { fetchMovies } from "@scenelog/api-client";
import type { Movie, MovieListResponse } from "@scenelog/types";

type FilmsPageProps = {
  baseUrl: string;
  path: string;
  onNavigate: (path: string) => void;
};

type CatalogState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; result: MovieListResponse };

function filmsPath(query: string, page?: number) {
  const params = new URLSearchParams();
  if (query) {
    params.set("query", query);
  }
  if (page !== undefined) {
    params.set("page", String(page));
  }
  const search = params.toString();
  return search ? `/films?${search}` : "/films";
}

export function FilmsPage({ baseUrl, path, onNavigate }: FilmsPageProps) {
  const { width, height } = useWindowDimensions();
  const isWide = width > 760;
  const params = new URLSearchParams(path.slice("/films".length).split("#")[0]);
  const query = params.get("query")?.trim() ?? "";
  const page = Number(params.get("page") || "1");
  const [searchInput, setSearchInput] = useState(query);
  const [attempt, setAttempt] = useState(0);
  const [catalog, setCatalog] = useState<CatalogState>({ status: "loading" });

  useEffect(() => {
    const request = new AbortController();
    const { signal } = request;

    async function loadMovies() {
      try {
        const result = await fetchMovies({ baseUrl, query, page, signal });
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

    void loadMovies();
    return () => request.abort();
  }, [baseUrl, query, page, attempt]);

  function handleRetry() {
    setCatalog({ status: "loading" });
    setAttempt((previousAttempt) => previousAttempt + 1);
  }

  function handleSearch() {
    Keyboard.dismiss();
    const destination = filmsPath(searchInput.trim());
    if (destination === path) {
      handleRetry();
      return;
    }
    onNavigate(destination);
  }

  return (
    <View style={[styles.page, isWide && styles.widePage, { minHeight: height / 2 }]}>
      <Text style={styles.eyebrow}>FIND YOUR NEXT SCENE</Text>
      <Text accessibilityRole="header" style={[styles.title, isWide && styles.wideTitle]}>
        {query ? `‘${query}’ 검색 결과` : "다음 장면을 골라볼까요?"}
      </Text>
      <Text style={styles.intro}>
        영화 정보는 로그인 없이. 나의 별점과 감상은 로그인 후 기록하세요.
      </Text>
      <View style={styles.form}>
        <TextInput
          accessibilityLabel="영화 검색"
          style={styles.input}
          placeholder="영화 제목 검색"
          placeholderTextColor="#666"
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
      {catalog.status === "loading" && (
        <ActivityIndicator accessibilityLabel="영화 목록 불러오는 중" color="#ff4b21" />
      )}
      {catalog.status === "error" && (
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
      {catalog.status === "ready" && (
        <>
          <MovieGrid movies={catalog.result.data} onNavigate={onNavigate} />
          <View style={styles.pagination} accessibilityLabel="영화 목록 페이지">
            {page > 1 && (
              <Pressable
                accessibilityRole="link"
                onPress={() => onNavigate(filmsPath(query, page - 1))}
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
                onPress={() => onNavigate(filmsPath(query, page + 1))}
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
  movies: Movie[];
  onNavigate: FilmsPageProps["onNavigate"];
};

function MovieGrid({ movies, onNavigate }: MovieGridProps) {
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
          onPress={() => onNavigate(`/movies/${encodeURIComponent(movie.id)}`)}
          style={({ pressed }) => [
            styles.card,
            isWide && styles.wideCard,
            width > 1000 && styles.largeCard,
            pressed && styles.pressed,
          ]}
        >
          {movie.poster && <Image source={{ uri: movie.poster }} style={styles.poster} />}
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

const styles = StyleSheet.create({
  page: {
    width: "100%",
    maxWidth: 1200,
    alignSelf: "center",
    paddingHorizontal: 24,
    marginTop: 35,
    marginBottom: 54,
  },
  widePage: { marginTop: 54 },
  eyebrow: { color: "#666", fontSize: 11, lineHeight: 20, fontWeight: "700", letterSpacing: 1.5 },
  title: {
    marginVertical: 23,
    color: "#161616",
    fontSize: 34,
    lineHeight: 41,
    fontWeight: "700",
    letterSpacing: -2,
  },
  wideTitle: { fontSize: 44, lineHeight: 53, marginVertical: 30 },
  intro: { color: "#666", fontSize: 16, lineHeight: 29 },
  form: { flexDirection: "row", gap: 12, marginVertical: 30 },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 52,
    padding: 15,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#ccc",
    backgroundColor: "#fff",
    color: "#161616",
    fontSize: 16,
  },
  searchButton: {
    justifyContent: "center",
    paddingHorizontal: 24,
    backgroundColor: "#171717",
    borderRadius: 14,
  },
  searchLabel: { color: "#fff", fontSize: 16 },
  pressed: { opacity: 0.65 },
  error: { alignItems: "center", gap: 16, paddingVertical: 30 },
  message: { color: "#666", fontSize: 16, lineHeight: 24, textAlign: "center" },
  empty: { paddingVertical: 60 },
  grid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -7, rowGap: 25 },
  wideGrid: { marginHorizontal: -10, rowGap: 30 },
  card: { width: "50%", paddingHorizontal: 7 },
  wideCard: { width: "25%", paddingHorizontal: 10 },
  largeCard: { width: "20%" },
  poster: { width: "100%", aspectRatio: 2 / 3, borderRadius: 12, backgroundColor: "#ededf0" },
  movieTitle: {
    marginTop: 12,
    marginBottom: 5,
    color: "#161616",
    fontSize: 15,
    lineHeight: 23,
    fontWeight: "700",
    letterSpacing: -0.3,
  },
  wideMovieTitle: { fontSize: 16, lineHeight: 24 },
  metadata: { color: "#666", fontSize: 12, lineHeight: 16 },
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
    borderColor: "#ddd",
    borderRadius: 99,
  },
  pageLabel: { color: "#161616", fontSize: 15 },
});

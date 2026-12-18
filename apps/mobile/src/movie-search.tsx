import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { fetchMovies } from "@scenelog/api-client";
import type { Movie } from "@scenelog/types";

type SearchState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "success"; movies: Movie[] };

export function MovieSearch({ baseUrl }: { baseUrl: string }) {
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState<SearchState>({ status: "idle" });
  const activeRequest = useRef<AbortController | null>(null);
  const query = searchInput.trim();
  const canSearch = query.length > 0 && search.status !== "loading";

  useEffect(() => {
    return () => activeRequest.current?.abort();
  }, []);

  function handleInputChange(value: string) {
    activeRequest.current?.abort();
    setSearchInput(value);
    setSearch({ status: "idle" });
  }

  async function handleSearch() {
    if (!canSearch) {
      return;
    }
    Keyboard.dismiss();
    activeRequest.current?.abort();
    const request = new AbortController();
    activeRequest.current = request;
    setSearch({ status: "loading" });
    try {
      const response = await fetchMovies({ baseUrl, query, page: 1, signal: request.signal });
      if (!request.signal.aborted) {
        setSearch({ status: "success", movies: response.data });
      }
    } catch (error) {
      if (request.signal.aborted) {
        return;
      }
      const message = error instanceof Error && error.name === "Error"
        ? error.message
        : "영화를 불러오지 못했어요. 연결 상태를 확인하고 다시 검색해 주세요.";
      setSearch({ status: "error", message });
    }
  }

  return (
    <>
      <View style={styles.form}>
        <TextInput
          accessibilityLabel="영화 제목"
          style={styles.input}
          placeholder="영화 제목 검색"
          placeholderTextColor="#65656c"
          value={searchInput}
          maxLength={100}
          returnKeyType="search"
          clearButtonMode="while-editing"
          onChangeText={handleInputChange}
          onSubmitEditing={handleSearch}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="검색"
          accessibilityState={{ disabled: !canSearch, busy: search.status === "loading" }}
          disabled={!canSearch}
          onPress={handleSearch}
          style={({ pressed }) => [styles.button, (!canSearch || pressed) && styles.dimmed]}
        >
          <Text style={styles.buttonTitle}>검색</Text>
        </Pressable>
      </View>
      {search.status === "loading" && (
        <ActivityIndicator accessibilityLabel="영화 검색 중" color="#ff4b21" />
      )}
      {search.status === "error" && (
        <Text accessibilityRole="alert" style={styles.message}>
          {search.message}
        </Text>
      )}
      {search.status === "success" && <MovieResults movies={search.movies} />}
    </>
  );
}

function MovieResults({ movies }: { movies: Movie[] }) {
  if (movies.length === 0) {
    return (
      <Text accessibilityLiveRegion="polite" style={styles.message}>
        검색 결과가 없어요. 다른 영화 제목을 입력해 보세요.
      </Text>
    );
  }

  return (
    <View style={styles.grid}>
      {movies.map((movie) => (
        <View key={movie.id} accessible style={styles.card}>
          {movie.poster ? (
            <Image source={{ uri: movie.poster }} style={styles.poster} />
          ) : (
            <View style={styles.poster}>
              <Text style={styles.metadata}>포스터 없음</Text>
            </View>
          )}
          <Text style={styles.movieTitle}>{movie.title}</Text>
          <Text style={styles.metadata}>
            {[movie.year ?? "개봉일 미정", ...movie.genres].join(" · ")}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { flexDirection: "row", gap: 10, marginBottom: 28 },
  input: {
    flex: 1,
    minHeight: 52,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#ccc",
    backgroundColor: "#fff",
    color: "#161616",
    fontSize: 16,
  },
  button: {
    justifyContent: "center",
    paddingHorizontal: 22,
    backgroundColor: "#161616",
    borderRadius: 14,
  },
  buttonTitle: { color: "#fff", fontSize: 16, fontWeight: "700" },
  dimmed: { opacity: 0.65 },
  message: { color: "#65656c", fontSize: 16, lineHeight: 24 },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 24 },
  card: { width: "48%", gap: 6 },
  poster: {
    width: "100%",
    aspectRatio: 2 / 3,
    borderRadius: 12,
    marginBottom: 4,
    backgroundColor: "#ededf0",
    alignItems: "center",
    justifyContent: "center",
  },
  movieTitle: { color: "#161616", fontSize: 17, fontWeight: "700" },
  metadata: { color: "#65656c", fontSize: 14 },
});

import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { fetchMovieDetail } from "@scenelog/api-client";
import type { MovieDetail } from "@scenelog/types";
import { MovieWatchAvailability } from "./movie-watch-availability";
import { getHttpsUrl } from "./watch-providers";

interface MovieDetailPageProps {
  baseUrl: string;
  movieId: string;
  onNavigate: (path: string) => void;
  onBackToFilms: () => void;
}

type MovieRequestState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "success"; movie: MovieDetail };

export function MovieDetailPage({
  baseUrl,
  movieId,
  onNavigate,
  onBackToFilms,
}: MovieDetailPageProps) {
  const { width, height } = useWindowDimensions();
  const isWide = width > 760;

  return (
    <View style={[styles.page, { minHeight: height / 2, marginTop: isWide ? 42 : 23 }]}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel="영화 둘러보기"
        onPress={onBackToFilms}
        style={({ pressed }) => [styles.backLink, pressed && styles.pressed]}
      >
        <Text style={styles.backText}>← 영화 둘러보기</Text>
      </Pressable>
      <MovieContent
        key={`${baseUrl}/${movieId}`}
        baseUrl={baseUrl}
        movieId={movieId}
        isWide={isWide}
        onNavigate={onNavigate}
      />
    </View>
  );
}

type MovieContentProps = Omit<MovieDetailPageProps, "onBackToFilms"> & { isWide: boolean };

function MovieContent({ baseUrl, movieId, isWide, onNavigate }: MovieContentProps) {
  const [request, setRequest] = useState<MovieRequestState>({ status: "loading" });
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadMovie() {
      try {
        const movie = await fetchMovieDetail({ baseUrl, id: movieId, signal: controller.signal });
        if (!controller.signal.aborted) {
          setRequest({ status: "success", movie });
        }
      } catch (error) {
        if (controller.signal.aborted) {
          return;
        }
        const message = error instanceof Error && error.name === "Error"
          ? error.message
          : "영화 정보를 불러오지 못했어요. 연결 상태를 확인해 주세요.";
        setRequest({ status: "error", message });
      }
    }

    void loadMovie();
    return () => controller.abort();
  }, [baseUrl, movieId, retryCount]);

  function handleRetry() {
    setRequest({ status: "loading" });
    setRetryCount((count) => count + 1);
  }

  if (request.status === "loading") {
    return <ActivityIndicator accessibilityLabel="영화 정보 불러오는 중" color="#ff4b21" />;
  }
  if (request.status === "error") {
    return (
      <View style={styles.error}>
        <Text accessibilityRole="alert" style={styles.description}>{request.message}</Text>
        <Pressable accessibilityRole="button" onPress={handleRetry} style={styles.button}>
          <Text style={styles.buttonText}>다시 시도</Text>
        </Pressable>
      </View>
    );
  }

  const { movie } = request;
  const posterUrl = getHttpsUrl(movie.poster);
  const facts = [
    { label: "개봉 연도", value: movie.year ?? "미정" },
    { label: "감독", value: movie.director ?? "정보 없음" },
    { label: "상영 시간", value: movie.runtime ? `${movie.runtime}분` : "정보 없음" },
    { label: "장르", value: movie.genres.join(" / ") || "정보 없음" },
  ];
  const recordPath = `/app?movie=${encodeURIComponent(movie.id)}&action=record#discover`;

  return (
    <View style={isWide ? styles.wideDetail : styles.detail}>
      {posterUrl && (
        <Image
          accessibilityLabel={`${movie.title} 포스터`}
          accessible
          source={{ uri: posterUrl }}
          style={[styles.poster, isWide && styles.widePoster]}
        />
      )}
      <View style={isWide && styles.wideContent}>
        <Text style={styles.eyebrow}>{movie.originalTitle}</Text>
        <Text accessibilityRole="header" style={[styles.title, isWide && styles.wideTitle]}>
          {movie.title}
        </Text>
        <View style={[styles.facts, isWide && styles.wideFacts]}>
          {facts.map(({ label, value }) => (
            <View accessible key={label} style={styles.fact}>
              <Text style={styles.label}>{label}</Text>
              <Text style={styles.value}>{value}</Text>
            </View>
          ))}
        </View>
        <Text accessibilityRole="header" style={styles.heading}>줄거리</Text>
        <Text style={styles.description}>
          {movie.description || "아직 등록된 줄거리가 없습니다."}
        </Text>
        <MovieWatchAvailability baseUrl={baseUrl} movieId={movie.id} title={movie.title} />
        <View style={styles.write}>
          <Text accessibilityRole="header" style={styles.heading}>
            이 영화, 어떻게 기억하나요?
          </Text>
          <Text style={styles.prompt}>나의 별점과 감상을 남기려면 로그인해 주세요.</Text>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="별점·감상 기록하기"
            onPress={() => onNavigate(recordPath)}
            style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          >
            <Text style={styles.buttonText}>별점·감상 기록하기 ↗</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    width: "100%",
    maxWidth: 1200,
    alignSelf: "center",
    marginBottom: 54,
    paddingHorizontal: 24,
  },
  backLink: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start", marginBottom: 28 },
  backText: { color: "#161616", fontSize: 16, lineHeight: 20 },
  pressed: { opacity: 0.65 },
  error: { gap: 16, alignItems: "center" },
  detail: { gap: 20 },
  wideDetail: { flexDirection: "row", alignItems: "flex-start", gap: 50 },
  wideContent: { flex: 1 },
  poster: { width: 180, maxWidth: "100%", aspectRatio: 2 / 3, borderRadius: 16, backgroundColor: "#ededf0" },
  widePoster: { width: 280 },
  eyebrow: { fontSize: 11, lineHeight: 20, letterSpacing: 1.5, fontWeight: "700", color: "#666" },
  title: { marginTop: 12, fontSize: 34, lineHeight: 41, letterSpacing: -2, fontWeight: "700", color: "#161616" },
  wideTitle: { fontSize: 44, lineHeight: 53 },
  facts: { flexDirection: "row", flexWrap: "wrap", gap: 22, marginVertical: 26 },
  wideFacts: { gap: 28 },
  fact: { maxWidth: "100%", gap: 8 },
  label: { fontSize: 12, color: "#65656c" },
  value: { fontSize: 14, color: "#161616" },
  heading: { fontSize: 24, fontWeight: "700", color: "#161616", marginBottom: 18 },
  description: { fontSize: 16, lineHeight: 31, color: "#454545" },
  write: { marginTop: 14, paddingTop: 26, borderTopWidth: 1, borderTopColor: "#ddd" },
  prompt: { fontSize: 16, lineHeight: 29, color: "#666", marginBottom: 16 },
  button: {
    alignSelf: "flex-start",
    backgroundColor: "#171717",
    paddingVertical: 17,
    paddingHorizontal: 23,
    borderRadius: 99,
  },
  buttonText: { color: "#fff", fontSize: 14, fontWeight: "700" },
});

import { useI18n } from "@moviemo/i18n/client";
import { createThemedStyles } from "../appearance";
import { useEffect, useState } from "react";
import {
  Image,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { Text } from "../typography";
import { loadMovieDetail } from "../movie-data";
import type { MovieDetail } from "@moviemo/types";
import { useArchive } from "../archive/context";
import { Action, SkeletonBlock } from "../archive/components";
import { MovieWatchAvailability, useWatchAvailability } from "./movie-watch-availability";
import { getHttpsUrl } from "./watch-providers";

interface MovieDetailPageProps {
  baseUrl: string;
  movieId: string;
  onRecord: (movie: MovieDetail) => void;
}

type MovieRequestState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "success"; movie: MovieDetail };

export function MovieDetailPage({
  baseUrl,
  movieId,
  onRecord,
}: MovieDetailPageProps) {
  const styles = useStyles();
  const { width, height } = useWindowDimensions();
  const isWide = width > 760;

  return (
    <View style={[styles.page, { minHeight: height / 2, marginTop: isWide ? 42 : 23 }]}>
      <MovieContent
        key={`${baseUrl}/${movieId}`}
        baseUrl={baseUrl}
        movieId={movieId}
        isWide={isWide}
        onRecord={onRecord}
      />
    </View>
  );
}

type MovieContentProps = MovieDetailPageProps & { isWide: boolean };

function MovieContent({ baseUrl, movieId, isWide, onRecord }: MovieContentProps) {
  const { t } = useI18n();
  const styles = useStyles();
  const { archive, overview, toggleWatchlist, saving, ready } = useArchive();
  const offers = useWatchAvailability(baseUrl, movieId);
  const [request, setRequest] = useState<MovieRequestState>({ status: "loading" });
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadMovie() {
      try {
        const movie = await loadMovieDetail({ baseUrl, id: movieId, signal: controller.signal });
        if (!controller.signal.aborted) {
          setRequest({ status: "success", movie });
        }
      } catch (error) {
        if (controller.signal.aborted) {
          return;
        }
        const message = error instanceof Error && error.name === "Error"
          ? error.message
          : t("영화 정보를 불러오지 못했어요. 연결 상태를 확인해 주세요.");
        setRequest({ status: "error", message });
      }
    }

    void loadMovie();
    return () => controller.abort();
  }, [baseUrl, movieId, retryCount, t]);

  function handleRetry() {
    setRequest({ status: "loading" });
    setRetryCount((count) => count + 1);
  }

  if (request.status === "loading") {
    return (
      <View accessible accessibilityLabel={t("영화 정보 불러오는 중")} accessibilityRole="progressbar"
        style={isWide ? styles.wideDetail : styles.detail}>
        <SkeletonBlock style={[styles.poster, isWide && styles.widePoster]} />
        <View style={isWide && styles.wideContent}>
          <SkeletonBlock style={{ height: 20, width: "42%" }} />
          <SkeletonBlock style={{ marginTop: 12, height: isWide ? 53 : 41, width: "70%" }} />
          <View style={[styles.facts, isWide && styles.wideFacts]}>
            {[54, 64, 54, 84].map((width, index) => (
              <View key={index} style={styles.fact}>
                <SkeletonBlock style={{ height: 14, width: 40 }} />
                <SkeletonBlock style={{ height: 17, width }} />
              </View>
            ))}
          </View>
          <SkeletonBlock style={[styles.watchlist, { height: 48, borderRadius: 32 }]} />
          <Text style={styles.heading}>{t("줄거리")}</Text>
          {[100, 100, 64].map((width, index) => (
            <SkeletonBlock key={index} style={{ height: 19, marginVertical: 6, width: `${width}%` }} />
          ))}
          <View style={styles.write}>
            <SkeletonBlock style={{ width: "82%", height: 29, marginBottom: 18 }} />
            <SkeletonBlock style={{ width: "90%", height: 29, marginBottom: 16 }} />
            <SkeletonBlock style={{ width: 170, height: 51, borderRadius: 99 }} />
          </View>
        </View>
      </View>
    );
  }
  if (request.status === "error") {
    return (
      <View style={styles.error}>
        <Text accessibilityRole="alert" style={styles.description}>{request.message}</Text>
        <Pressable accessibilityRole="button" onPress={handleRetry} style={styles.button}>
          <Text style={styles.buttonText}>{t("다시 시도")}</Text>
        </Pressable>
      </View>
    );
  }

  const { movie } = request;
  const saved = archive.watchlist.includes(movie.id);
  const posterUrl = getHttpsUrl(movie.poster);
  const facts = [
    { label: t("개봉 연도"), value: movie.year ?? t("개봉 연도 미정") },
    { label: t("감독"), value: movie.director ?? t("정보 없음") },
    { label: t("상영 시간"), value: movie.runtime ? t("{runtime}분", { runtime: movie.runtime }) : t("정보 없음") },
    { label: t("장르"), value: movie.genres.map(genre => t(genre)).join(" / ") || t("정보 없음") },
  ];

  return (
    <View style={isWide ? styles.wideDetail : styles.detail}>
      {posterUrl && (
        <Image
          accessibilityLabel={t("{title} 포스터", { title: movie.title })}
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
        <View style={styles.watchlist}>
          <Action secondary disabled={(!overview && !ready) || saving} label={saved ? t("♥ 보고 싶은 영화에서 빼기") : t("♡ 보고 싶은 영화에 담기")}
            onPress={() => void toggleWatchlist(movie)} />
        </View>
        <Text accessibilityRole="header" style={styles.heading}>{t("줄거리")}</Text>
        <Text style={styles.description}>
          {movie.description || t("아직 등록된 줄거리가 없습니다.")}
        </Text>
        <View style={styles.write}>
          <Text accessibilityRole="header" style={styles.heading}>
            {t("이 영화, 어떻게 기억하나요?")}</Text>
          <Text style={styles.prompt}>{t("이 영화에 나만의 별점과 감상을 남겨보세요.")}</Text>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={t("별점·감상 기록하기")}
            onPress={() => onRecord(movie)}
            style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          >
            <Text style={styles.buttonText}>{t("별점·감상 기록하기")}</Text>
          </Pressable>
        </View>
        <MovieWatchAvailability offers={offers} title={movie.title} />
      </View>
    </View>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  page: {
    width: "100%",
    maxWidth: 1200,
    alignSelf: "center",
    marginBottom: 54,
    paddingHorizontal: 24,
  },
  pressed: { opacity: 0.65 },
  error: { gap: 16, alignItems: "center" },
  detail: { gap: 20 },
  wideDetail: { flexDirection: "row", alignItems: "flex-start", gap: 50 },
  wideContent: { flex: 1 },
  poster: { width: 180, maxWidth: "100%", aspectRatio: 2 / 3, borderRadius: 16, backgroundColor: colors.subtle },
  widePoster: { width: 280 },
  eyebrow: { fontSize: 11, lineHeight: 20, letterSpacing: 1.5, fontWeight: "700", color: colors.muted },
  title: { marginTop: 12, fontSize: 34, lineHeight: 41, letterSpacing: -2, fontWeight: "700", color: colors.text },
  wideTitle: { fontSize: 44, lineHeight: 53 },
  facts: { flexDirection: "row", flexWrap: "wrap", gap: 22, marginVertical: 26 },
  wideFacts: { gap: 28 },
  fact: { maxWidth: "100%", gap: 8 },
  label: { fontSize: 12, color: colors.muted },
  value: { fontSize: 14, color: colors.text },
  heading: { fontSize: 24, fontWeight: "700", color: colors.text, marginBottom: 18 },
  description: { fontSize: 16, lineHeight: 31, color: colors.secondary },
  watchlist: { marginBottom: 24 },
  write: { marginTop: 14, paddingTop: 26, borderTopWidth: 1, borderTopColor: colors.border },
  prompt: { fontSize: 16, lineHeight: 29, color: colors.muted, marginBottom: 16 },
  button: {
    alignSelf: "flex-start",
    backgroundColor: colors.action,
    paddingVertical: 17,
    paddingHorizontal: 23,
    borderRadius: 99,
  },
  buttonText: { color: colors.onAction, fontSize: 14, fontWeight: "700" },
}));

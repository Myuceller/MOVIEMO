import { createThemedStyles } from "./appearance";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import type { Movie } from "@moviemo/types";
import type { FilmLog } from "@moviemo/domain";
import {
  buildRecommendationHistory, chooseNewGenres, describeBasis, describeReason, describeShortReason,
  getGenreOffset, selectGenrePicks, takePage, toCrewRequests, type CrewRequest, type RecommendationCategory,
} from "@moviemo/domain/movie-recommendation";
import { useArchive } from "./archive";
import { Chip, Poster } from "./archive/components";
import { seoulDate } from "./archive/model";
import { loadCrewWorks, loadMovies } from "./movie-data";

async function fetchCredits(origin: string, request: CrewRequest, signal: AbortSignal) {
  const works = await loadCrewWorks(origin, request, signal);
  return [request.movieId, works] as const;
}

async function fetchGenre(origin: string, genre: { id: number; name: string }, signal: AbortSignal) {
  const response = await loadMovies({
    baseUrl: origin, signal, query: "", page: 1, filters: { genreId: genre.id, sort: "acclaimed" },
  });
  return { genre: genre.name, movies: response.data };
}

// 찜 등으로 보관함이 갱신돼도 같은 요청은 다시 시작하지 않는다.
function useBatch<Request, Data>(
  origin: string,
  requests: Request[],
  fetchOne: (origin: string, request: Request, signal: AbortSignal) => Promise<Data>,
) {
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify(requests);
  const [result, setResult] = useState<{ key: string; items: Data[]; failed: boolean }>();
  useEffect(() => {
    const controller = new AbortController();
    const batch: Request[] = JSON.parse(key);
    void Promise.allSettled(batch.map(request => fetchOne(origin, request, controller.signal))).then(responses => {
      if (controller.signal.aborted) return;
      const items = responses.flatMap(response => response.status === "fulfilled" ? [response.value] : []);
      setResult({ key, items, failed: items.length < batch.length });
    });
    return () => controller.abort();
  }, [origin, key, fetchOne, attempt]);
  return {
    result: result?.key === key ? result : undefined,
    retry: () => setAttempt(count => count + 1),
  };
}

interface RecommendationsProps {
  latest: FilmLog[];
  category: RecommendationCategory;
  onDetails: (id: string) => void;
}

export function Recommendations({ latest, category, onDetails }: RecommendationsProps) {
  const styles = useStyles();
  const { origin, archive, openMovie, toggleWatchlist, saving } = useArchive();
  const [page, setPage] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const history = useMemo(() => buildRecommendationHistory(archive.catalog, latest), [archive.catalog, latest]);
  const seeds = useMemo(() => history.getSeeds(category), [history, category]);
  const ranking = useMemo(() => {
    if (category === "overall") return [];
    return history.rankCategoryFilms(category);
  }, [history, category]);
  const overall = category === "overall";
  const pageSize = overall ? 5 : 3;
  const [dayKey] = useState(() => seoulDate());
  const offset = getGenreOffset(dayKey, page);
  const genres = overall ? chooseNewGenres(history.recordedGenres, offset) : [];

  // 두 목록은 서로의 응답을 기다리지 않고 준비가 끝나는 순서대로 보여준다.
  const credits = useBatch(origin, toCrewRequests(seeds), fetchCredits);
  const alternatives = useBatch(origin, genres, fetchGenre);
  const matches = useMemo(() => {
    if (!credits.result) return [];
    return history.recommendForDay(seeds, new Map(credits.result.items), dayKey);
  }, [history, seeds, credits.result, dayKey]);
  const shown = takePage(matches, page, pageSize);
  const fresh = selectGenrePicks({
    groups: alternatives.result?.items ?? [],
    offset,
    isSeen: history.isSeen,
    avoidRepeatsWith: shown.map(item => item.movie.id),
  });
  const basis = overall && describeBasis(history.categories);
  const theme = history.categories.find(item => item.key === category);

  function film(movie: Movie, reason: string, featured = false) {
    const saved = archive.watchlist.includes(movie.id);
    return (
      <View key={movie.id} style={[styles.line, featured && styles.feature]}>
        <Pressable accessibilityRole="button" style={styles.film} onPress={() => onDetails(movie.id)}>
          <Poster movie={movie} origin={origin} style={featured && styles.poster} />
          <View style={styles.flex}>
            <Text style={styles.movie}>{movie.title}</Text>
            <Text style={styles.body}>{reason}</Text>
          </View>
        </Pressable>
        <Pressable accessibilityRole="button" disabled={saving} accessibilityState={{ selected: saved }}
          accessibilityLabel={movie.title + (saved ? " 찜 해제" : " 찜하기")} style={styles.save}
          onPress={() => void toggleWatchlist(movie)}>
          <Text style={styles.heart}>{saved ? "♥" : "♡"}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <>
      <View style={styles.headingRow}>
        <Text style={styles.heading}>취향에 맞는 영화</Text>
        {(overall || matches.length > pageSize) && <Chip label="새로 고르기" onPress={() => setPage(value => value + 1)} />}
      </View>
      {basis && <Text style={styles.body}>{basis.topLabel}{basis.particle} 중심으로 골랐어요. {basis.othersPhrase}</Text>}
      {!credits.result && <ActivityIndicator accessibilityLabel="취향 추천 불러오는 중" color="#ff4b21" />}
      {credits.result?.failed && <Chip label="가져오지 못한 추천 다시 시도" onPress={credits.retry} />}
      {!seeds.length && <Text style={styles.body}>{theme?.label ?? "영화"}에 3.5점 이상 주면 관련 작품을 추천해요.</Text>}
      {!!seeds.length && credits.result && !credits.result.failed && !matches.length && (
        <Text style={styles.body}>새로 고를 영화를 찾지 못했어요.</Text>
      )}
      {shown.map((match, index) => {
        const title = history.movieById.get(match.links[0].movieId)?.title ?? "내 영화";
        if (index !== 0 || !overall) return film(match.movie, describeShortReason(match, title));
        const { lead, score, tail } = describeReason(match, title);
        return film(match.movie, lead + score + tail, true);
      })}
      {overall && (
        <>
          <Text style={styles.heading}>오늘은 새롭게</Text>
          {!alternatives.result && <ActivityIndicator accessibilityLabel="새 장르 추천 불러오는 중" color="#ff4b21" />}
          {alternatives.result?.failed && <Chip label="가져오지 못한 장르 다시 시도" onPress={alternatives.retry} />}
          {fresh.map(({ genre, movie }) => film(movie, genre + " · 평소에 잘 보지 않던 장르예요."))}
          {alternatives.result && !alternatives.result.failed && !fresh.length && (
            <Text style={styles.body}>다른 장르로 새로 골라 보세요.</Text>
          )}
        </>
      )}
      {theme && ranking.length > 0 && (
        <>
          <Text style={styles.heading}>{theme.label} 점수 순 · {theme.count}편</Text>
          {ranking.slice(0, expanded ? undefined : 5).map(({ movie, log, score }, index) => (
            <Pressable key={movie.id} style={styles.line} onPress={() => openMovie(movie, log)} accessibilityRole="button">
              <Text style={styles.body}>{index + 1}위</Text>
              <Poster movie={movie} origin={origin} />
              <Text style={[styles.movie, styles.flex]}>{movie.title}</Text>
              <Text style={styles.movie}>★ {score.toFixed(1)}</Text>
            </Pressable>
          ))}
          {ranking.length > 5 && <Chip label={expanded ? "접기" : "전체 순위 보기"} onPress={() => setExpanded(value => !value)} />}
        </>
      )}
    </>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: 10 },
  headingRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 },
  heading: { color: colors.text, fontSize: 19, fontWeight: "800" },
  flex: { flex: 1, gap: 6 },
  save: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  heart: { color: colors.accent, fontSize: 25 },
  feature: { backgroundColor: colors.card, padding: 12, borderRadius: 16 },
  poster: { width: 86, height: 129, borderRadius: 10 },
  film: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
  movie: { flexShrink: 1, fontSize: 16, fontWeight: "700", color: colors.text },
  body: { color: colors.muted, fontSize: 14, lineHeight: 21 },
}));

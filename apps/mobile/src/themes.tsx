import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { fetchMovies } from "@moviemo/api-client";
import type { ArchiveThemeKey, CrewWorks, Movie } from "@moviemo/types";
import { themes } from "@moviemo/domain";
import {
  chooseCategorySeeds, chooseNewGenres, chooseSeeds, describeShortReason, findLikedGenres,
  rankRecommendations, summarizeCategories, toCrewRequests,
} from "@moviemo/domain/movie-recommendation";
import { useArchive } from "./archive";
import { Chip, LoadNotice, Poster } from "./archive/components";
import { useTaste } from "./use-taste";
import { requestJson } from "./native-api";

interface Pick {
  movie: Movie;
  reason: string;
}

type Category = ArchiveThemeKey | "overall";

function usePicks(category: Category) {
  const { origin, archive } = useArchive();
  const { latest } = useTaste();
  const [attempt, setAttempt] = useState(0);
  const inputs = useMemo(() => {
    const titles = new Map(archive.catalog.map(movie => [movie.id, movie]));
    const watched = latest.flatMap(log => titles.get(log.movieId) ?? []);
    const seenIds = new Set(watched.map(movie => movie.id));
    const seenTitles = new Set(watched.map(movie => movie.title + "|" + movie.year));
    const isSeen = (movie: Movie) => seenIds.has(movie.id) || seenTitles.has(movie.title + "|" + movie.year);
    const canFollow = (id: string) => /^[1-9]\d*$/.test(id) && titles.has(id);
    const seeds = category === "overall" ? chooseSeeds(latest, canFollow) : chooseCategorySeeds(latest, category, canFollow);
    return { titles, watched, isSeen, seeds };
  }, [latest, archive.catalog, category]);
  const [result, setResult] = useState<{ inputs: typeof inputs; attempt: number; picks: Pick[]; failed: boolean }>();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const { seeds, titles, watched, isSeen } = inputs;
    async function load() {
      const works = new Map<string, CrewWorks[]>();
      let failed = false;
      const requests = toCrewRequests(seeds);
      await Promise.all(requests.map(async ({ movieId, roles }) => {
        try {
          const query = new URLSearchParams({ roles: roles.join(",") });
          const response = await requestJson<{ data: CrewWorks[] }>(
            origin, "/api/movies/" + movieId + "/crew-works?" + query, undefined, { signal },
          );
          works.set(movieId, response.data);
        } catch {
          failed = true;
        }
      }));
      if (signal.aborted) return;
      const matches = rankRecommendations({
        seeds, worksByMovie: works, isSeen, categories: summarizeCategories(latest),
        likedGenres: findLikedGenres(latest, archive.catalog),
      });
      const picks = matches.map(match => ({
        movie: match.movie,
        reason: describeShortReason(match, titles.get(match.links[0].movieId)?.title ?? "내 영화"),
      }));
      if (category === "overall") {
        const genres = chooseNewGenres(watched.map(movie => movie.genres), Math.floor(Date.now() / 86400000));
        const suggestions = await Promise.all(genres.map(async genre => {
          try {
            const movies = await fetchMovies({
              baseUrl: origin, signal, query: "", page: 1, filters: { genreId: genre.id, sort: "acclaimed" },
            });
            return movies.data.filter(movie => !isSeen(movie)).slice(0, 3).map(movie => ({
              movie, reason: "새롭게 만나 볼 " + genre.name + " 영화",
            }));
          } catch {
            failed = true;
            return [];
          }
        }));
        for (const pick of suggestions.flat()) {
          if (!picks.some(item => item.movie.id === pick.movie.id)) picks.push(pick);
        }
      }
      if (!signal.aborted) setResult({ inputs, attempt, picks, failed });
    }
    void load().catch(() => {
      if (!signal.aborted) setResult({ inputs, attempt, picks: [], failed: true });
    });
    return () => controller.abort();
  }, [origin, inputs, category, latest, archive.catalog, attempt]);

  return {
    result: result?.inputs === inputs && result.attempt === attempt ? result : undefined,
    retry: () => setAttempt(count => count + 1),
  };
}

export function ThemesScreen({ onDetails }: { onDetails: (id: string) => void }) {
  const { origin, loading, error, refresh, archive, openMovie, toggleWatchlist } = useArchive();
  const { latest, insights, ratedCount } = useTaste();
  const [category, setCategory] = useState<Category>("overall");
  const [selected, setSelected] = useState("");
  const [limit, setLimit] = useState(8);
  const { result, retry } = usePicks(category);
  const insight = insights.find(item => item.id === selected);
  const summary = summarizeCategories(latest);

  function selectCategory(value: Category) {
    setCategory(value);
    setLimit(8);
  }

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.title}>테마별 취향</Text>
      <LoadNotice loading={loading} error={error} refresh={refresh} />
      <Text style={styles.body}>
        {ratedCount ? "영화 " + ratedCount + "편의 별점을 바탕으로 취향을 살펴봐요." : "별점과 테마 점수를 남기고 내 취향을 알아보세요."}
      </Text>
      <View style={styles.grid}>
        {themes.map((theme, index) => (
          <Pressable key={theme.key} accessibilityRole="button" onPress={() => selectCategory(theme.key)}
            style={[styles.tile, { backgroundColor: theme.color }]}>
            <Text style={styles.movie}>{theme.label}　{summary[index].count}편</Text>
            <Text style={styles.title}>{summary[index].average?.toFixed(1) ?? "—"}</Text>
          </Pressable>
        ))}
      </View>
      {!!insights.length && (
        <ScrollView horizontal contentContainerStyle={styles.row} showsHorizontalScrollIndicator={false}>
          {insights.map(item => (
            <Pressable key={item.id} onPress={() => setSelected(insight === item ? "" : item.id)}
              style={[styles.card, { borderColor: item === insight ? "#ff4b21" : "#ddd" }]}>
              <Text style={styles.body}>{item.label}</Text>
              <Text style={styles.heading}>{item.big} · {item.name}</Text>
              <Text style={styles.body}>{item.rank?.foot || item.sentence}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
      {insight && (
        <View style={styles.detail}>
          {insight.rank && (
            <>
              <Text style={styles.movie}>좋아한 순</Text>
              {insight.rank.liked.map((row, index) => (
                <Text key={row.name} style={styles.body}>{index + 1}위　{row.name} · {row.count}편 · ★ {row.average.toFixed(1)}</Text>
              ))}
              <Text style={styles.movie}>많이 본 순</Text>
              {insight.rank.watched.map((row, index) => (
                <Text key={row.name} style={styles.body}>{index + 1}위　{row.name} · {row.count}편</Text>
              ))}
            </>
          )}
          {insight.stats.map(([label, value]) => <Text key={label} style={styles.body}>{label}　{value}</Text>)}
          {insight.films.map(({ movie, log }) => (
            <Pressable key={movie.id} onPress={() => openMovie(movie, log)} style={styles.line}>
              <Poster movie={movie} origin={origin} />
              <Text style={styles.movie}>{movie.title}　★ {log.rating}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <Text style={styles.heading}>다음에 볼 영화</Text>
      <ScrollView horizontal contentContainerStyle={styles.row} showsHorizontalScrollIndicator={false}>
        <Chip label="종합" selected={category === "overall"} onPress={() => selectCategory("overall")} />
        {themes.map(item => <Chip key={item.key} selected={item.key === category} label={item.label}
          onPress={() => selectCategory(item.key)} />)}
      </ScrollView>
      {!result && <ActivityIndicator color="#ff4b21" />}
      {result?.failed && <Chip label="가져오지 못한 추천 다시 시도" onPress={retry} />}
      {result && !result.failed && !result.picks.length && <Text style={styles.body}>좋아하는 영화에 테마 점수를 남기면 관련 작품을 추천해요.</Text>}
      {result?.picks.slice(0, limit).map(({ movie, reason }) => (
        <View key={movie.id} style={styles.line}>
          <Pressable accessibilityRole="button" style={styles.film} onPress={() => onDetails(movie.id)}>
            <Poster movie={movie} origin={origin} />
            <View style={styles.flex}>
              <Text style={styles.movie}>{movie.title}</Text>
              <Text style={styles.body}>{reason}</Text>
            </View>
          </Pressable>
          <Chip label="찜" selected={archive.watchlist.includes(movie.id)} onPress={() => void toggleWatchlist(movie)} />
        </View>
      ))}
      {result && result.picks.length > limit && <Chip label="더 보기" onPress={() => setLimit(value => value + 8)} />}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 18, gap: 14, paddingBottom: 48 },
  flex: { flex: 1, gap: 6 },
  title: { color: "#171717", fontSize: 28, letterSpacing: -1, fontWeight: "900" },
  heading: { color: "#171717", fontSize: 20, fontWeight: "800" },
  body: { color: "#535353", fontSize: 14, lineHeight: 21 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tile: { flexGrow: 1, width: "47%", padding: 16, gap: 12, borderRadius: 18 },
  row: { gap: 8, paddingVertical: 4 },
  card: { gap: 8, width: 234, padding: 16, backgroundColor: "#fff", borderRadius: 18, borderWidth: 1 },
  detail: { padding: 16, borderRadius: 18, gap: 12, backgroundColor: "#fff" },
  line: { flexDirection: "row", alignItems: "center", gap: 10 },
  film: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
  movie: { flexShrink: 1, fontSize: 16, fontWeight: "700", color: "#171717" },
});

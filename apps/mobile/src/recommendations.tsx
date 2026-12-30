import { useI18n } from "@moviemo/i18n/client";
import { createThemedStyles, useAppearance } from "./appearance";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Animated, ScrollView, StyleSheet, View, type ViewStyle } from "react-native";
import { Text } from "./typography";
import { FeedbackButton } from "./press-feedback";
import { useEntrance, useTabOffset } from "./taste-motion";
import Ionicons from "@expo/vector-icons/Ionicons";
import { josa } from "@moviemo/domain/korean";
import type { Movie } from "@moviemo/types";
import type { FilmLog } from "@moviemo/domain";
import {
  buildRecommendationHistory, chooseNewGenres, describeBasis, describeReason, describeShortReason,
  CREW_ROLE_BY_CATEGORY, directionParticle, ROLE_PERSON_NAMES,
  getGenreOffset, selectGenrePicks, takePage, toCrewRequests, type CrewRequest, type RecommendationCategory,
} from "@moviemo/domain/movie-recommendation";
import { useArchive } from "./archive";
import { Chip, Poster, SkeletonBlock } from "./archive/components";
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
  const { locale, region } = useI18n();
  const key = JSON.stringify({ locale, region, requests });
  const [result, setResult] = useState<{ key: string; items: Data[]; failed: boolean }>();
  useEffect(() => {
    const controller = new AbortController();
    const batch: Request[] = JSON.parse(key).requests;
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

export function RecommendationPlaceholder({ featured = false }: { featured?: boolean }) {
  const { t } = useI18n();
  const styles = useStyles();
  return (
    <View style={styles.line} accessible accessibilityRole="progressbar" accessibilityLabel={t("추천 영화 불러오는 중")}>
      <View style={styles.film}>
        <SkeletonBlock style={featured ? styles.poster : { width: 64, aspectRatio: 2 / 3, borderRadius: 8 }} />
        <View style={styles.flex}>
          <SkeletonBlock style={{ width: "76%", height: 22 }} />
          <SkeletonBlock style={{ width: "96%", height: 16, marginTop: 6 }} />
          <SkeletonBlock style={{ width: "52%", height: 16 }} />
        </View>
      </View>
      <SkeletonBlock style={{ width: 32, height: 32, borderRadius: 16 }} />
    </View>
  );
}

function CategoryPanel({ children, fromX, durationMs, style }: {
  children: ReactNode;
  fromX: number;
  durationMs: number;
  style: ViewStyle;
}) {
  const progress = useEntrance(durationMs);
  const translateX = progress.interpolate({ inputRange: [0, 1], outputRange: [fromX, 0] });
  return (
    <Animated.View style={[style, { transform: [{ translateX }] }]}>
      {children}
    </Animated.View>
  );
}

function RecommendationSpotlight({ category, direction, children }: {
  category: RecommendationCategory;
  direction: number;
  children: ReactNode;
}) {
  const styles = useStyles();
  // 제목이나 추천 이유가 길어져도 다른 탭을 누를 때마다 탭 줄이 오르내리지 않게 한다.
  const [minHeight, setMinHeight] = useState(408);
  return (
    <View
      style={[styles.spotlight, { minHeight }]}
      onLayout={event => {
        const height = event.nativeEvent.layout.height;
        setMinHeight(previous => Math.max(previous, height));
      }}
    >
      <CategoryPanel key={category} fromX={direction * 24} durationMs={380} style={styles.spotlightBody}>
        {children}
      </CategoryPanel>
    </View>
  );
}

function RecommendationRow({ children }: { children: ReactNode }) {
  const styles = useStyles();
  const progress = useEntrance(200);
  const opacity = progress.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] });
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [4, 0] });
  return (
    <Animated.View style={[styles.line, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}

function CategoryTabs({ tabs, selectedIndex, onSelect }: {
  tabs: { key: RecommendationCategory; label: string }[];
  selectedIndex: number;
  onSelect: (index: number) => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const [tabWidth, setTabWidth] = useState(0);
  const translateX = useTabOffset(selectedIndex, tabWidth);

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={t("추천 항목")}
      style={styles.tabs}
      onLayout={event => setTabWidth(event.nativeEvent.layout.width / tabs.length)}
    >
      {tabs.map((tab, index) => (
        <FeedbackButton
          key={tab.key}
          accessibilityRole="tab"
          accessibilityState={{ selected: index === selectedIndex }}
          onPress={() => onSelect(index)}
          style={styles.tab}
        >
          <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.tabText, index === selectedIndex && styles.active]}>
            {t(tab.label)}
          </Text>
        </FeedbackButton>
      ))}
      <Animated.View
        pointerEvents="none"
        style={[styles.tabLine, { width: tabWidth, transform: [{ translateX }] }]}
      />
    </View>
  );
}

type RecommendationsProps = { latest: FilmLog[] } & ({
  category: RecommendationCategory;
  overallPage: number;
  onNextOverall: () => void;
  onSearch: () => void;
  onSelect: (category: RecommendationCategory) => void;
  onSeeAll?: never;
} | {
  category: "overall";
  overallPage?: never;
  onNextOverall?: never;
  onSeeAll: () => void;
  onSelect?: never;
  onSearch?: never;
});

export function Recommendations({
  latest, category, onSeeAll, onSearch, onSelect, overallPage, onNextOverall,
}: RecommendationsProps) {
  const { t, locale } = useI18n();
  const styles = useStyles();
  const { colors } = useAppearance();
  const { origin, archive, openMovie, toggleWatchlist, saving } = useArchive();
  const [localPage, setLocalPage] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [direction, setDirection] = useState(0);
  const history = useMemo(() => buildRecommendationHistory(archive.catalog, latest), [archive.catalog, latest]);
  const seeds = useMemo(() => history.getSeeds(category), [history, category]);
  const ranking = useMemo(() => {
    if (category === "overall") return [];
    return history.rankCategoryFilms(category);
  }, [history, category]);
  const overall = category === "overall";
  const page = overall ? overallPage ?? localPage : localPage;
  const pageSize = overall && !onSeeAll ? 5 : 3;
  const [dayKey] = useState(() => seoulDate());
  const offset = getGenreOffset(dayKey, page);
  const genres = overall && !onSeeAll ? chooseNewGenres(history.recordedGenres, offset) : [];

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
  const basis = overall && describeBasis(history.categories, { locale, t });
  const englishBasis = locale === "en" && basis ? basis.topLabel + basis.othersPhrase : "";
  const theme = history.categories.find(item => item.key === category);

  function film(movie: Movie, reason: string, featured = false) {
    const saved = archive.watchlist.includes(movie.id);
    const content = (
      <>
        <FeedbackButton accessibilityRole="button" style={styles.film} onPress={() => openMovie(movie)}>
          <Poster movie={movie} origin={origin} style={featured && styles.poster} />
          <View style={styles.flex}>
            <Text style={styles.movie}>{movie.title}</Text>
            <Text style={styles.body}>{reason}</Text>
          </View>
        </FeedbackButton>
        <FeedbackButton accessibilityRole="button" disabled={saving} accessibilityState={{ selected: saved }}
          accessibilityLabel={saved ? t("{title} 찜 해제", { title: movie.title }) : t("{title} 찜하기", { title: movie.title })} style={styles.save}
          onPress={() => void toggleWatchlist(movie)}>
          <Ionicons name={saved ? "bookmark" : "bookmark-outline"} size={23} color={saved ? colors.accent : colors.text} />
        </FeedbackButton>
      </>
    );
    if (featured || onSeeAll) {
      return <View key={movie.id} style={[styles.line, featured && styles.feature]}>{content}</View>;
    }
    return <RecommendationRow key={movie.id}>{content}</RecommendationRow>;
  }

  const tabs = [{ key: "overall" as const, label: t("전체") }, ...history.categories];
  const selectedIndex = tabs.findIndex(tab => tab.key === category);
  const hero = overall ? shown[0] : undefined;
  const rows = overall ? shown.slice(1) : shown;
  function nextPage() {
    if (overall && onNextOverall) onNextOverall();
    else setLocalPage(value => value + 1);
  }

  function selectTab(index: number) {
    if (index === selectedIndex || !onSelect) return;
    setDirection(index > selectedIndex ? 1 : -1);
    setLocalPage(0);
    setExpanded(false);
    onSelect(tabs[index].key);
  }

  function recommendationRow(match: typeof shown[number]) {
    const title = history.movieById.get(match.links[0].movieId)?.title ?? t("내 영화");
    const reason = describeShortReason(match, title, { locale, t });
    return film(match.movie, reason);
  }

  if (onSeeAll) {
    return (
      <View style={styles.content}>
        {!seeds.length ? <Text style={styles.body}>{t("별점을 남기면 취향에 맞는 영화를 골라드릴게요.")}</Text>
          : englishBasis ? <Text style={styles.body}>{englishBasis}</Text>
          : basis ? <Text style={styles.body} accessibilityLanguage="ko">{basis.topLabel}{basis.particle} 중심으로 골랐어요. {basis.othersPhrase}</Text>
          : <Text style={styles.body}>{t("별점과 좋아한 장르로 골랐어요.")}</Text>}
        {!!seeds.length && !credits.result && <RecommendationPlaceholder />}
        {credits.result?.failed && <Chip label={t("추천 다시 불러오기")} onPress={credits.retry} />}
        {!!seeds.length && credits.result && !credits.result.failed && !shown.length && (
          <Text style={styles.body}>{t("새로 고를 영화를 찾지 못했어요.")}</Text>
        )}
        {shown.map(recommendationRow)}
        <View style={styles.headingRow}>
          <Chip label={t("자세히 보기")} selected onPress={onSeeAll} />
          {matches.length > pageSize && <Chip label={t("새로 고르기")} onPress={nextPage} />}
        </View>
      </View>
    );
  }

  function featuredFilm(match: typeof shown[number]) {
    const title = history.movieById.get(match.links[0].movieId)?.title ?? t("내 영화");
    const { lead, score, tail } = describeReason(match, title, { locale, t });
    return film(match.movie, lead + score + tail, true);
  }

  return (
    <>
      <RecommendationSpotlight category={category} direction={direction}>
        {theme ? (
          <>
            <Text style={styles.title}>
              {locale === "ko"
                ? <><Text style={styles.highlight}>{theme.label}</Text>{directionParticle(theme.label)}{"\n"}{t("고른 영화")}</>
                : t("{category} 점수로 고른 영화", { category: t(theme.label) })}
            </Text>
            <Text style={styles.stat}>
              {theme.average === null ? t("아직 평가한 영화가 없어요") : t("{count}편 평가 · 평균 ★ {score}", { count: theme.count, score: theme.average.toFixed(1) })}
            </Text>
            <Text style={styles.lead}>
              {seeds.length
                ? t("{label} 점수를 높게 준 영화의 {role} 따라갔어요.", {
                    label: t(theme.label),
                    role: locale === "ko"
                      ? josa(ROLE_PERSON_NAMES[CREW_ROLE_BY_CATEGORY[theme.key]], "을", "를")
                      : t(ROLE_PERSON_NAMES[CREW_ROLE_BY_CATEGORY[theme.key]]),
                  })
                : t("{label}에 3.5점 이상 준 영화가 생기면 골라드릴게요.", { label: t(theme.label) })}
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.ratings}>
              {ranking.map(({ movie, score }) => (
                <FeedbackButton key={movie.id} accessibilityRole="button" onPress={() => openMovie(movie)}
                  accessibilityLabel={t("{title} {label} {score}점", { title: movie.title, label: t(theme.label), score: score.toFixed(1) })} style={styles.rating}>
                  <Poster movie={movie} origin={origin} style={styles.smallPoster} />
                  <Text style={styles.stat}>★ {score.toFixed(1)}</Text>
                </FeedbackButton>
              ))}
              <FeedbackButton style={styles.add} accessibilityRole="button" onPress={onSearch}>
                <Ionicons name="add" color={colors.muted} size={24} />
                <Text style={styles.body}>{t("평가하기")}</Text>
              </FeedbackButton>
            </ScrollView>
          </>
        ) : (
          <>
            <Text style={styles.title}>{t("오늘은 이 영화\n어때요?")}</Text>
            <Text style={styles.lead}>
              {!seeds.length ? t("별점을 남기면 취향에 맞는 영화를 골라드릴게요.")
                : englishBasis ? englishBasis
                : basis ? <Text accessibilityLanguage="ko"><Text style={styles.stat}>{basis.topLabel}</Text>{basis.particle} 가장 높은 비중으로
                  {basis.othersPhrase ? ",\n" + basis.othersPhrase : " 고려했어요."}</Text>
                : t("별점과 좋아한 장르로 골랐어요.")}
            </Text>
            {hero && featuredFilm(hero)}
            {!seeds.length && <Chip label={t("영화 평가하기")} onPress={onSearch} />}
            {!!seeds.length && !credits.result && <RecommendationPlaceholder featured />}
          </>
        )}
      </RecommendationSpotlight>
      <CategoryTabs tabs={tabs} selectedIndex={selectedIndex} onSelect={selectTab} />
      <CategoryPanel key={category} fromX={direction * 12} durationMs={240} style={styles.content}>
        {credits.result?.failed && <Chip label={t("가져오지 못한 추천 다시 시도")} onPress={credits.retry} />}
        {theme && !seeds.length && <Text style={styles.body}>{t("아직 고를 영화가 없어요.")}</Text>}
        {theme && !!seeds.length && !credits.result && <RecommendationPlaceholder />}
        {!!seeds.length && credits.result && !credits.result.failed && !matches.length && (
          <Text style={styles.body}>{t("새로 고를 영화를 찾지 못했어요.")}</Text>
        )}
        {!!rows.length && (
          <View style={styles.headingRow}>
            <Text style={styles.heading}>{overall ? t("취향에 맞는 영화") : t("추천")}</Text>
            {(overall || matches.length > pageSize) && <Chip label={t("새로 고르기")} onPress={nextPage} />}
          </View>
        )}
        {rows.map(recommendationRow)}
        {overall && (
          <>
            <View style={styles.headingRow}>
              <Text style={styles.heading}>{t("오늘은 새롭게")}</Text>
              {rows.length ? <Text style={styles.body}>{t("평소에 안 보던 장르")}</Text>
                : <Chip label={t("새로 고르기")} onPress={nextPage} />}
            </View>
            {!alternatives.result && <RecommendationPlaceholder />}
            {alternatives.result?.failed && <Chip label={t("가져오지 못한 장르 다시 시도")} onPress={alternatives.retry} />}
            {fresh.map(({ genre, movie }) => film(movie, t("{genre} · 평소에 잘 보지 않던 장르예요.", { genre: t(genre) })))}
            {alternatives.result && !alternatives.result.failed && !fresh.length && (
              <Text style={styles.body}>{t("다른 장르로 새로 골라 보세요.")}</Text>
            )}
          </>
        )}
        {theme && ranking.length > 0 && (
          <>
            <Text style={styles.heading}>{t("{category} 점수 순 · {count}편", { category: t(theme.label), count: theme.count })}</Text>
            {ranking.slice(0, expanded ? undefined : 5).map(({ movie, log, score }, index) => (
              <FeedbackButton key={movie.id} style={styles.line} onPress={() => openMovie(movie, log)} accessibilityRole="button">
                <Text style={styles.body}>{t("{rank}위", { rank: index + 1 })}</Text>
                <Poster movie={movie} origin={origin} />
                <Text style={[styles.movie, styles.flex]}>{movie.title}</Text>
                <Text style={styles.movie}>★ {score.toFixed(1)}</Text>
              </FeedbackButton>
            ))}
            {ranking.length > 5 && <Chip label={expanded ? t("접기") : t("전체 {count}편 보기", { count: ranking.length })} onPress={() => setExpanded(value => !value)} />}
          </>
        )}
        {theme && <Chip label={t("{category} 평가하기", { category: t(theme.label) })} onPress={onSearch} />}
      </CategoryPanel>
    </>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  spotlight: {
    overflow: "hidden",
    backgroundImage: `linear-gradient(180deg, ${colors.card} 45%, ${colors.background} 90%)`,
  },
  spotlightBody: { paddingHorizontal: 17, paddingVertical: 30, gap: 14, alignItems: "flex-start" },
  title: { color: colors.text, fontSize: 32, lineHeight: 40, letterSpacing: -1.4, fontWeight: "800" },
  highlight: { color: colors.accent, fontWeight: "800" },
  stat: { fontSize: 16, fontWeight: "700", color: colors.text },
  lead: { color: colors.secondary, fontSize: 16, lineHeight: 24 },
  ratings: { gap: 12 },
  rating: { gap: 6, alignItems: "center" },
  smallPoster: { width: 78, height: 117, borderRadius: 10 },
  add: {
    borderWidth: 1, borderStyle: "dashed", borderColor: colors.muted, borderRadius: 10,
    width: 78, height: 117, alignItems: "center", justifyContent: "center",
  },
  tabs: { flexDirection: "row", marginHorizontal: 17, borderBottomWidth: 1, borderColor: colors.border },
  tab: { flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center" },
  tabLine: { position: "absolute", bottom: -1, left: 0, height: 3, backgroundColor: colors.text },
  active: { color: colors.text },
  tabText: { color: colors.muted, fontWeight: "700", fontSize: 16 },
  content: { gap: 16, paddingHorizontal: 17, paddingVertical: 24 },
  line: { flexDirection: "row", alignItems: "center", gap: 10 },
  headingRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 },
  heading: { color: colors.text, fontSize: 21, fontWeight: "800", letterSpacing: -0.6 },
  flex: { flex: 1, gap: 6 },
  save: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  feature: { width: "100%" },
  poster: { width: 112, height: 168, borderRadius: 14 },
  film: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
  movie: { flexShrink: 1, fontSize: 17, fontWeight: "700", color: colors.text },
  body: { color: colors.muted, fontSize: 14, lineHeight: 21 },
}));

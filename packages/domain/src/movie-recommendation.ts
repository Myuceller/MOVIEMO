/**
 * Recommendations made only from the user's ratings and records (no AI).
 * How often a category is rated sets its weight; high scores pick the films whose makers are followed.
 */
import type { Locale, Translator } from "@moviemo/i18n";
import type { CrewRole, CrewWorks, GenreMovies, Movie } from "@moviemo/types";
import { hasFinalConsonant, josa } from "./korean";
import { themes, type FilmLog, type ThemeKey } from "./film-log";
import { TMDB_MOVIE_GENRES } from "./tmdb-genres";

export const CREW_ROLE_BY_CATEGORY: Record<ThemeKey, CrewRole> = {
  ost: "composer",
  visual: "cinematographer",
  story: "writer",
  direction: "director",
};
export const ROLE_LABELS: Record<CrewRole, string> = { director: "연출", writer: "각본", composer: "음악", cinematographer: "촬영" };
export const ROLE_PERSON_NAMES: Record<CrewRole, string> = {
  director: "감독",
  writer: "각본가",
  composer: "음악감독",
  cinematographer: "촬영감독",
};

const MIN_FOLLOWED_SCORE = 3.5;
const MAX_SEEDS = 6;
/** Below this many category seeds, films with a high star rating are followed as well. */
const MIN_SEEDS = 3;
const SEEDS_BY_CATEGORY_RANK = [3, 2];
const OVERALL_WEIGHT = 0.2;
const MIN_CATEGORY_WEIGHT = 0.05;
const DAILY_POOL_SIZE = 24;
const MILLISECONDS_PER_DAY = 86_400_000;
const GENRE_CANDIDATE_LIMIT = 10;
const NEW_GENRE_POOL = [
  "공포", "애니메이션", "코미디", "범죄", "판타지", "액션", "미스터리", "모험",
  "스릴러", "음악", "다큐멘터리", "SF", "역사", "전쟁", "드라마", "로맨스",
];

export interface CategorySummary {
  key: ThemeKey;
  label: string;
  count: number;
  average: number | null;
  /** Share of all category ratings, 0 to 1. */
  weight: number;
}

export type RecommendationCategory = ThemeKey | "overall";

export interface Seed {
  movieId: string;
  /** "overall" follows a high star rating rather than a category score. */
  category: RecommendationCategory;
  score: number;
}

export interface CrewRequest {
  movieId: string;
  roles: CrewRole[];
}

export interface RecommendationLink extends Seed {
  role: CrewRole;
  personId: number;
  personName: string;
  strength: number;
}

export interface Recommendation {
  movie: Movie;
  /** Strongest first; always at least one. */
  links: RecommendationLink[];
  points: number;
}

function movieTitleKey(movie: Movie) {
  return `${movie.title}|${movie.year}`;
}

/** 영화별 최신 기록으로 추천에 필요한 조회 기준을 한 번 만든다. */
export function buildRecommendationHistory<TMovie extends Movie>(movies: TMovie[], latestLogs: FilmLog[]) {
  const movieById = new Map(movies.map(movie => [movie.id, movie]));
  const watchedIds = new Set(latestLogs.map(log => log.movieId));
  const watchedMovies = latestLogs.flatMap(log => movieById.get(log.movieId) ?? []);
  const watchedTitles = new Set(watchedMovies.map(movieTitleKey));
  const categories = summarizeCategories(latestLogs);
  const likedGenres = findLikedGenres(latestLogs, movies);

  // 샘플 영화와 TMDB 영화가 서로 다른 ID로 같은 작품을 가리킬 수 있다.
  function isSeen(movie: Movie) {
    return watchedIds.has(movie.id) || watchedTitles.has(movieTitleKey(movie));
  }

  function canFollow(movieId: string) {
    return /^[1-9]\d*$/.test(movieId) && movieById.has(movieId);
  }

  function getSeeds(category: RecommendationCategory) {
    if (category === "overall") {
      return chooseSeeds(latestLogs, canFollow);
    }
    return chooseCategorySeeds(latestLogs, category, canFollow);
  }

  function rankCategoryFilms(category: ThemeKey) {
    return latestLogs
      .flatMap(log => {
        const movie = movieById.get(log.movieId);
        const score = log.themes[category];
        return movie && score !== undefined ? [{ movie, score, log }] : [];
      })
      .sort((left, right) => right.score - left.score || left.movie.title.localeCompare(right.movie.title));
  }

  function recommendForDay(seeds: Seed[], worksByMovie: ReadonlyMap<string, CrewWorks[]>, dayKey: string) {
    const ranked = rankRecommendations({ seeds, worksByMovie, categories, likedGenres, isSeen });
    return mixRecommendationsForDay(ranked, dayKey);
  }

  return {
    movieById,
    categories,
    recordedGenres: watchedMovies.map(movie => movie.genres),
    isSeen,
    getSeeds,
    rankCategoryFilms,
    recommendForDay,
  };
}

/** `logs` holds the latest record of each movie, here and in the functions below. */
export function summarizeCategories(logs: FilmLog[]): CategorySummary[] {
  const scoresByCategory = themes.map(theme => ({
    ...theme,
    scores: logs.flatMap(log => {
      const score = log.themes[theme.key];
      return score === undefined ? [] : [score];
    }),
  }));
  const totalCount = scoresByCategory.reduce((sum, category) => sum + category.scores.length, 0);
  return scoresByCategory.map(({ key, label, scores }) => ({
    key,
    label,
    count: scores.length,
    average: scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null,
    weight: totalCount ? scores.length / totalCount : 0,
  }));
}

function chooseTopScored(
  logs: FilmLog[],
  category: Seed["category"],
  limit: number,
  canFollow: (movieId: string) => boolean,
): Seed[] {
  const scoreOf = (log: FilmLog) => (category === "overall" ? log.rating : log.themes[category]) ?? 0;
  return logs
    .filter(log => canFollow(log.movieId) && scoreOf(log) >= MIN_FOLLOWED_SCORE)
    .sort((a, b) => scoreOf(b) - scoreOf(a) || (b.rating ?? 0) - (a.rating ?? 0) || b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit)
    .map(log => ({ movieId: log.movieId, category, score: scoreOf(log) }));
}

export function chooseCategorySeeds(logs: FilmLog[], category: ThemeKey, canFollow: (movieId: string) => boolean): Seed[] {
  return chooseTopScored(logs, category, SEEDS_BY_CATEGORY_RANK[0], canFollow);
}

/** Films to follow for the combined recommendation; often-rated categories get more of them. */
export function chooseSeeds(logs: FilmLog[], canFollow: (movieId: string) => boolean): Seed[] {
  const rated = summarizeCategories(logs).filter(category => category.count > 0).sort((a, b) => b.count - a.count);
  const seeds = rated
    .flatMap((category, rank) => chooseTopScored(logs, category.key, SEEDS_BY_CATEGORY_RANK[rank] ?? 1, canFollow))
    .slice(0, MAX_SEEDS);
  if (seeds.length >= MIN_SEEDS) return seeds;

  const followedIds = new Set(seeds.map(seed => seed.movieId));
  const overall = chooseTopScored(logs, "overall", MAX_SEEDS, movieId => canFollow(movieId) && !followedIds.has(movieId));
  return [...seeds, ...overall.slice(0, MIN_SEEDS + 1 - seeds.length)];
}

function roleFor(category: Seed["category"]): CrewRole {
  return category === "overall" ? "director" : CREW_ROLE_BY_CATEGORY[category];
}

/** One request per film, asking only for the roles its seeds follow. */
export function toCrewRequests(seeds: Seed[]): CrewRequest[] {
  const rolesByMovie = new Map<string, Set<CrewRole>>();
  for (const seed of seeds) {
    const roles = rolesByMovie.get(seed.movieId) ?? new Set<CrewRole>();
    rolesByMovie.set(seed.movieId, roles.add(roleFor(seed.category)));
  }
  return [...rolesByMovie].map(([movieId, roles]) => ({ movieId, roles: [...roles] }));
}

function scoreLinks(links: RecommendationLink[]) {
  const strengthsByRole = new Map<CrewRole, number[]>();
  for (const link of links) strengthsByRole.set(link.role, [...(strengthsByRole.get(link.role) ?? []), link.strength]);
  // Each role counts once in full; a second film pointing the same way adds a little.
  return [...strengthsByRole.values()].reduce((sum, strengths) => sum + Math.max(...strengths) + 0.05 * (strengths.length - 1), 0);
}

/** One film per person first, then their second films, so one filmmaker does not fill the list. */
function spreadByPerson(recommendations: Recommendation[]) {
  const rounds: Recommendation[][] = [];
  const countByPerson = new Map<number, number>();
  for (const recommendation of recommendations) {
    const { personId } = recommendation.links[0];
    const round = countByPerson.get(personId) ?? 0;
    (rounds[round] ??= []).push(recommendation);
    countByPerson.set(personId, round + 1);
  }
  return rounds.flat();
}

export function rankRecommendations(input: {
  seeds: Seed[];
  worksByMovie: ReadonlyMap<string, CrewWorks[]>;
  categories: CategorySummary[];
  likedGenres: ReadonlySet<string>;
  isSeen: (movie: Movie) => boolean;
}): Recommendation[] {
  const { seeds, worksByMovie, categories, likedGenres, isSeen } = input;
  const candidates = new Map<string, { movie: Movie; links: RecommendationLink[] }>();

  for (const seed of seeds) {
    const role = roleFor(seed.category);
    const works = worksByMovie.get(seed.movieId)?.find(entry => entry.role === role);
    if (!works) continue;
    const weight = seed.category === "overall"
      ? OVERALL_WEIGHT
      : Math.max(MIN_CATEGORY_WEIGHT, categories.find(category => category.key === seed.category)?.weight ?? 0);
    for (const movie of works.movies) {
      if (isSeen(movie) || !movie.poster) continue;
      const candidate = candidates.get(movie.id) ?? { movie, links: [] };
      candidate.links.push({ ...seed, role, personId: works.person.id, personName: works.person.name, strength: weight * seed.score / 5 });
      candidates.set(movie.id, candidate);
    }
  }

  const ranked = [...candidates.values()].map(({ movie, links }) => {
    const genreAffinity = movie.genres.length ? movie.genres.filter(genre => likedGenres.has(genre)).length / movie.genres.length : 0;
    return {
      movie,
      links: [...links].sort((a, b) => b.strength - a.strength),
      points: scoreLinks(links) + 0.15 * genreAffinity + 0.2 * ((movie.rating ?? 0) / 5),
    };
  }).sort((a, b) => b.points - a.points || a.movie.id.localeCompare(b.movie.id));
  return spreadByPerson(ranked);
}

// 웹과 앱이 같은 날짜에 같은 순서로 추천하도록 날짜 문자열을 시드로 사용한다.
function createSeededRandom(seed: string) {
  let state = 2166136261;
  for (const character of seed) {
    state = Math.imul(state ^ character.charCodeAt(0), 16777619);
  }
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** 상위 후보만 섞고 같은 제작자의 영화를 분산한다. 이후 후보의 점수 순서는 유지한다. */
export function mixRecommendationsForDay(recommendations: Recommendation[], dayKey: string): Recommendation[] {
  const random = createSeededRandom(dayKey);
  const mixed = recommendations.slice(0, DAILY_POOL_SIZE);
  for (let index = mixed.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [mixed[index], mixed[swapIndex]] = [mixed[swapIndex], mixed[index]];
  }
  return [...spreadByPerson(mixed), ...recommendations.slice(DAILY_POOL_SIZE)];
}

/** The `page`-th group of `count` items, wrapping around at the end. */
export function takePage<T>(items: T[], page: number, count: number): T[] {
  if (items.length <= count) return items;
  return Array.from({ length: count }, (_, index) => items[(page * count + index) % items.length]);
}

export function findLikedGenres(logs: FilmLog[], movies: readonly { id: string; genres: string[] }[]) {
  const likedIds = new Set(logs.filter(log => (log.rating ?? 0) >= 4).map(log => log.movieId));
  return new Set(movies.filter(movie => likedIds.has(movie.id)).flatMap(movie => movie.genres));
}

export function getGenreOffset(dayKey: string, page: number) {
  return Math.floor(Date.parse(dayKey) / MILLISECONDS_PER_DAY) + page;
}

interface GenrePickOptions {
  groups: GenreMovies[];
  offset: number;
  isSeen: (movie: Movie) => boolean;
  /** 한 화면에서 중복을 피할 때 이미 노출한 영화와 앞 장르에서 고른 영화를 제외한다. */
  avoidRepeatsWith?: string[];
}

export function selectGenrePicks({ groups, offset, isSeen, avoidRepeatsWith }: GenrePickOptions) {
  const selectedIds = avoidRepeatsWith ? new Set(avoidRepeatsWith) : undefined;
  return groups.flatMap(({ genre, movies }) => {
    const candidates = movies
      .filter(movie => movie.poster && !isSeen(movie) && !selectedIds?.has(movie.id))
      .slice(0, GENRE_CANDIDATE_LIMIT);
    if (!candidates.length) {
      return [];
    }
    const movie = candidates[offset % candidates.length];
    selectedIds?.add(movie.id);
    return [{ genre, movie }];
  });
}

/** Genres the user has not (or has rarely) recorded. `offset` moves through them day by day. */
export function chooseNewGenres(recordedGenres: string[][], offset: number, count = 2) {
  const recordCounts = new Map<string, number>();
  for (const genre of recordedGenres.flat()) recordCounts.set(genre, (recordCounts.get(genre) ?? 0) + 1);
  const countOf = (genre: string) => recordCounts.get(genre) ?? 0;
  let rarest = NEW_GENRE_POOL.filter(genre => countOf(genre) === 0);
  if (rarest.length < count) rarest = [...NEW_GENRE_POOL].sort((a, b) => countOf(a) - countOf(b)).slice(0, 6);
  return Array.from({ length: count }, (_, index) => rarest[(offset * count + index) % rarest.length])
    .flatMap(name => {
      const genre = TMDB_MOVIE_GENRES.find(candidate => candidate.name === name);
      return genre ? [genre] : [];
    });
}

/** The crew roles the strongest person shares with the followed films, e.g. writer and director. */
export function sharedRoles({ links }: Recommendation): CrewRole[] {
  const samePerson = links.filter(link => link.personId === links[0].personId);
  return [...new Set(samePerson.map(link => link.role))];
}

type RecommendationLanguage = {
  locale: Locale;
  t: Translator;
};

/** Why this film, with the user's own score kept separate so it can be emphasised. */
export function describeReason(
  recommendation: Recommendation,
  followedTitle: string,
  language?: RecommendationLanguage,
) {
  const [link] = recommendation.links;
  const roles = sharedRoles(recommendation);
  const isWriterAndDirector = roles.includes("writer") && roles.includes("director");
  const category = themes.find(theme => theme.key === link.category);
  const person = ROLE_PERSON_NAMES[link.role];
  if (language?.locale === "en") {
    const { t } = language;
    const lead = category
      ? t("〈{title}〉 {category}에 ", { title: followedTitle, category: t(category.label) })
      : t("〈{title}〉에 별점 ", { title: followedTitle });
    const tail = isWriterAndDirector
      ? t("을 줬죠. 각본과 감독이 같아요.")
      : t("을 줬죠. 같은 {person}의 작품이에요.", { person: t(person).toLowerCase() });
    return { lead, score: t("{rating}점", { rating: link.score.toFixed(1) }), tail };
  }
  const match = isWriterAndDirector ? "각본과 감독이 같아요." : `같은 ${person}${hasFinalConsonant(person) ? "이에요." : "예요."}`;
  return {
    lead: category ? `〈${followedTitle}〉 ${category.label}에 ` : `〈${followedTitle}〉에 별점 `,
    score: `${link.score.toFixed(1)}점`,
    tail: `을 줬죠. ${match}`,
  };
}

export function describeShortReason(
  recommendation: Recommendation,
  followedTitle: string,
  language?: RecommendationLanguage,
) {
  const roles = sharedRoles(recommendation);
  if (language?.locale === "en") {
    const { t } = language;
    if (roles.includes("writer") && roles.includes("director")) {
      return t("〈{title}〉와 각본과 감독이 같아요.", { title: followedTitle });
    }
    const person = t(ROLE_PERSON_NAMES[recommendation.links[0].role]).toLowerCase();
    return t("〈{title}〉의 {person} 참여작", { title: followedTitle, person });
  }
  if (roles.includes("writer") && roles.includes("director")) {
    return `〈${followedTitle}〉${hasFinalConsonant(followedTitle) ? "을" : "를"} 쓰고 만든 감독이에요.`;
  }
  const [{ role }] = recommendation.links;
  if (role === "director") return `〈${followedTitle}〉의 감독이에요.`;
  if (role === "writer") return `〈${followedTitle}〉의 각본가가 썼어요.`;
  return `〈${followedTitle}〉의 ${josa(ROLE_PERSON_NAMES[role], "이", "가")} 참여했어요.`;
}

/** TMDB gives some names only in their own script; those are left out rather than shown unreadable. */
export function isReadableName(name: string) {
  return !/[^\p{Script=Hangul}\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(name);
}

/** The line under the headline: which categories the recommendation weighed. */
export function describeBasis(categories: CategorySummary[], language?: RecommendationLanguage) {
  const [top, ...rest] = categories.filter(category => category.count > 0).sort((a, b) => b.count - a.count);
  if (!top) return null;
  const others = rest.map(category => category.label);
  if (language?.locale === "en") {
    const { t } = language;
    const otherLabels = others.map(label => t(label)).join(" · ");
    const othersPhrase = otherLabels
      ? t(" 우선, {categories}도 함께 고려했어요.", { categories: otherLabels })
      : t(" 중심으로 골랐어요.");
    return { topLabel: t(top.label), particle: "", othersPhrase };
  }
  let othersPhrase = "";
  if (others.length === 1) othersPhrase = `${others[0]}도 함께 고려했어요.`;
  if (others.length === 2) othersPhrase = `${josa(others[0], "과", "와")} ${others[1]}도 함께 고려했어요.`;
  if (others.length > 2) othersPhrase = `${others.join("·")}도 함께 고려했어요.`;
  return { topLabel: top.label, particle: hasFinalConsonant(top.label) ? "을" : "를", othersPhrase };
}

/** "로" after a vowel or ㄹ, otherwise "으로". */
export function directionParticle(word: string) {
  const code = [...word].pop()!.charCodeAt(0);
  if (code < 0xac00 || code > 0xd7a3) return "로";
  const finalConsonant = (code - 0xac00) % 28;
  return finalConsonant === 0 || finalConsonant === 8 ? "로" : "으로";
}

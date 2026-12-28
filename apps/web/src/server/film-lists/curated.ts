import "server-only";
import awardLists from "@/data/film-lists/awards.json";
import unlinkedWinners from "@/data/film-lists/categories/unlinked-winners.json";
import directorLists from "@/data/film-lists/directors.json";
import posterIndex from "@/data/film-lists/posters.json";
import { normalizeMovie } from "@/lib/archive-movies";
import type { AwardSeries, DiscoverySourceItem, UnlinkedWinner } from "@/types/list-discovery";
import { awardCategories, ceremonies, findCompetitionEdition, getEditionKey } from "./award-categories";

export interface CuratedList {
  id: string;
  kind: "award" | "director";
  title: string;
  description: string;
  items: DiscoverySourceItem[];
  award?: AwardSeries;
  unlinkedWinners?: UnlinkedWinner[];
}

const awardDescriptions: Record<string, [string, string]> = {
  oscars: ["아카데미 작품상", "연도는 아카데미 시상식이 열린 해를 기준으로 해요."],
  cannes: ["칸 황금종려상", "그랑프리가 최고상이던 시기의 수상작도 포함해요."],
  venice: ["베니스 황금사자상", "베니스 영화제의 최고상을 받은 영화들이에요."],
  berlin: ["베를린 황금곰상", "장편 경쟁 부문에서 최고상을 받은 영화들이에요."],
  "blue-dragon": ["청룡영화상 최우수작품상", "후보작은 시상식이 재개된 1990년 제11회부터 볼 수 있어요."],
  baeksang: ["백상예술대상 영화부문 작품상", "영화 부문 후보작은 2005년부터 볼 수 있어요."],
  "golden-globes": ["골든글로브 드라마 작품상", "뮤지컬·코미디 작품상은 별도 부문에서 볼 수 있어요."],
  bafta: ["영국 아카데미 작품상", "영국영화상과 작품상을 따로 모았어요."],
  "japan-academy": ["일본 아카데미 작품상", "일본 아카데미의 최우수 작품상 수상작이에요. 우수 작품상에 오른 영화도 함께 볼 수 있어요."],
  buil: ["부일영화상 최우수작품상", "1958년에 시작해 2008년 재개한 부일영화상의 수상작이에요."],
  annie: ["애니 어워즈 장편 애니메이션상", "시상식이 열린 해를 기준으로 해요. 독립 장편 애니메이션은 별도 부문에서 볼 수 있어요."],
  sundance: ["선댄스 영화제 미국 극영화 심사위원대상", "미국 극영화 수상작을 1985년부터 모았어요. 월드 시네마와 다큐멘터리, 관객상도 부문별로 볼 수 있어요."],
  biff: ["부산국제영화제 부산 어워드 대상", "2025년 신설된 경쟁 부문의 대상 수상작이에요. 뉴 커런츠상은 1996년부터 볼 수 있어요."],
  bifan: ["부천국제판타스틱영화제 부천 초이스 장편 작품상", "부천 초이스 장편 부문에서 작품상을 받은 영화들이에요."],
};

interface MovieEntry {
  movieId: string;
  title: string;
  year: number;
  awardYear?: number;
  competitionKey?: string;
  awardEdition?: number;
  posterPath?: string | null;
}

const posters: Record<string, { title: string; path: string | null }> = posterIndex;
const unlinkedByCategory: Record<string, UnlinkedWinner[]> = unlinkedWinners;

function createItem({ movieId, year, title, awardYear, posterPath }: MovieEntry) {
  const poster = posters[movieId];
  const path = poster?.path ?? posterPath;
  const movie = normalizeMovie({
    id: movieId,
    title: awardYear && poster?.title && /[가-힣]/.test(poster.title) ? poster.title : title,
    originalTitle: title,
    year,
    poster: path ? "https://image.tmdb.org/t/p/w500" + path : null,
    genres: [],
    description: "",
    rating: null,
    source: "tmdb",
  });
  return { movie, note: "", awardYear };
}

function buildAwardItems(entries: MovieEntry[]) {
  // 상세 목록에는 회차만 담고, 후보 명단은 사용자가 해당 회차를 열 때 불러온다.
  return entries.map(entry => ({
    ...createItem(entry),
    competitionKey: entry.competitionKey,
    awardEdition: entry.awardEdition,
  }));
}

function winningEntries(category: typeof awardCategories[number], primaryKeys?: Set<string>) {
  const entries: MovieEntry[] = [];
  const { sharedCompetitionId, primaryId } = category;
  for (const edition of category.editions) {
    const key = getEditionKey(edition);
    let hasCompetition = edition.items.some(movie => !movie.won);
    if (sharedCompetitionId) {
      hasCompetition = sharedCompetitionId === primaryId
        ? Boolean(primaryKeys?.has(key))
        : Boolean(findCompetitionEdition(sharedCompetitionId, key));
    }
    for (const movie of edition.items) {
      if (!movie.won) continue;
      if (!movie.movieId || !movie.year) {
        throw new Error(`수상작 정보가 없습니다. ${category.id} ${key} ${movie.title}`);
      }
      entries.push({
        movieId: movie.movieId,
        title: movie.title,
        year: movie.year,
        posterPath: movie.posterPath,
        awardYear: edition.awardYear,
        awardEdition: edition.awardEdition,
        competitionKey: hasCompetition ? key : undefined,
      });
    }
  }
  return entries;
}

function buildAwardSeries(primary: { id: string; items: MovieEntry[] }): CuratedList[] {
  const { name, primaryLabel, competitionLabel } = ceremonies[primary.id];
  const [title, description] = awardDescriptions[primary.id];
  const primaryItems = buildAwardItems(primary.items);
  const award: AwardSeries = {
    name,
    primaryId: primary.id,
    competitionLabel,
    categories: [{ id: primary.id, label: primaryLabel, itemCount: primaryItems.length }],
  };
  const lists: CuratedList[] = [
    { id: primary.id, kind: "award", title, description, items: primaryItems, award },
  ];
  const competitionKeys = new Set(primaryItems.flatMap(item => item.competitionKey ? [item.competitionKey] : []));
  for (const category of awardCategories) {
    if (category.primaryId !== primary.id || category.id === primary.id) continue;
    const entries = winningEntries(category, competitionKeys);
    award.categories.push({ id: category.id, label: category.label, itemCount: entries.length });
    lists.push({
      id: category.id,
      kind: "award",
      title: name + " " + category.label,
      description: "",
      items: buildAwardItems(entries),
      unlinkedWinners: unlinkedByCategory[category.id],
      award,
    });
  }
  return lists;
}

function buildDirectorList(list: typeof directorLists[number]): CuratedList {
  return {
    id: list.id,
    kind: "director",
    title: list.name + "의 영화들",
    description: list.description,
    items: list.items.map(createItem),
  };
}

const primaryCategories = awardCategories.filter(category => category.id === category.primaryId);

export const curatedLists: CuratedList[] = [
  ...awardLists.flatMap(buildAwardSeries),
  ...primaryCategories.flatMap(category => buildAwardSeries({ id: category.id, items: winningEntries(category) })),
  ...directorLists.map(buildDirectorList),
];

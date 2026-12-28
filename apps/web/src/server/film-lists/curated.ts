import "server-only";
import awardLists from "@/data/film-lists/awards.json";
import unlinkedWinners from "@/data/film-lists/categories/unlinked-winners.json";
import directorLists from "@/data/film-lists/directors.json";
import posterIndex from "@/data/film-lists/posters.json";
import { normalizeMovie } from "@/lib/archive-movies";
import type { AwardSeries, DiscoverySourceItem, UnlinkedWinner } from "@/types/list-discovery";
import { awardCategories, ceremonies, getEditionKey } from "./award-categories";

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
  oscars: ["아카데미 작품상", "해마다 아카데미가 작품상으로 기억한 영화들을 시상식 순서로 모았어요."],
  cannes: ["칸 황금종려상", "1955년부터 칸 영화제의 최고상을 받은 장편들. 최고상 명칭이 그랑프리였던 시기도 포함했어요."],
  venice: ["베니스 황금사자상", "베니스 영화제의 황금사자상 수상작으로 세계 영화의 변화를 따라가 보세요."],
  berlin: ["베를린 황금곰상", "베를린 영화제의 장편 경쟁부문에서 황금곰상을 받은 영화들이에요."],
  "blue-dragon": ["청룡영화상 최우수작품상", "1963년부터 청룡영화상이 선정한 한국 영화예요. 후보 명단은 1990년 재개된 제11회부터 볼 수 있어요."],
  baeksang: ["백상예술대상 영화부문 작품상", "1965년부터 영화부문 작품상을 받은 영화를 모았어요. 후보 명단은 2005년부터 볼 수 있어요."],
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

function buildAwardSeries(primary: typeof awardLists[number]): CuratedList[] {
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
  const competitionKeys = new Set(primaryItems.map(item => item.competitionKey));
  for (const category of awardCategories) {
    if (category.primaryId !== primary.id) continue;
    const entries: MovieEntry[] = [];
    for (const edition of category.editions) {
      const key = getEditionKey(edition);
      const hasCompetition = competitionLabel === "경쟁작"
        ? competitionKeys.has(key)
        : edition.items.some(movie => !movie.won);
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

export const curatedLists: CuratedList[] = [
  ...awardLists.flatMap(buildAwardSeries),
  ...directorLists.map(buildDirectorList),
];

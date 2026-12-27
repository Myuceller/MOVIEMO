import "server-only";
import awardLists from "@/data/film-lists/awards.json";
import directorLists from "@/data/film-lists/directors.json";
import posterIndex from "@/data/film-lists/posters.json";
import { normalizeMovie } from "@/lib/archive-movies";
import type { DiscoverySourceItem } from "@/types/list-discovery";

export interface CuratedList {
  id: string;
  kind: "award" | "director";
  title: string;
  description: string;
  items: DiscoverySourceItem[];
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
}

const posters: Record<string, { title: string; path: string | null }> = posterIndex;

function createItem({ movieId, year, title, awardYear }: MovieEntry) {
  const poster = posters[movieId];
  const movie = normalizeMovie({
    id: movieId,
    title: awardYear && poster?.title && /[가-힣]/.test(poster.title) ? poster.title : title,
    originalTitle: title,
    year,
    poster: poster?.path ? "https://image.tmdb.org/t/p/w500" + poster.path : null,
    genres: [],
    description: "",
    rating: null,
    source: "tmdb",
  });
  return { movie, note: "", awardYear };
}

function buildAwardList(list: { id: string; items: MovieEntry[] }): CuratedList {
  const [title, description] = awardDescriptions[list.id];
  // 상세 목록에는 회차만 담고, 후보 명단은 사용자가 해당 회차를 열 때 불러온다.
  const items = list.items.map(entry => ({
    ...createItem(entry),
    competitionKey: entry.competitionKey,
    awardEdition: entry.awardEdition,
  }));
  return { id: list.id, kind: "award", title, description, items };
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
  ...awardLists.map(buildAwardList),
  ...directorLists.map(buildDirectorList),
];

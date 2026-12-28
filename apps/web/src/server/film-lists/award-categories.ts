import "server-only";
import annie from "@/data/film-lists/categories/annie.json";
import bafta from "@/data/film-lists/categories/bafta.json";
import bifan from "@/data/film-lists/categories/bifan.json";
import biff from "@/data/film-lists/categories/biff.json";
import buil from "@/data/film-lists/categories/buil.json";
import festivalCategories from "@/data/film-lists/categories/festivals.json";
import goldenGlobes from "@/data/film-lists/categories/golden-globes.json";
import japanAcademy from "@/data/film-lists/categories/japan-academy.json";
import koreanCategories from "@/data/film-lists/categories/korea.json";
import oscarCategories from "@/data/film-lists/categories/oscars.json";
import sundance from "@/data/film-lists/categories/sundance.json";
import type { AwardSeries, CompetitionMovie } from "@/types/list-discovery";

interface AwardEdition {
  awardYear: number;
  awardEdition?: number;
  source: string;
  items: CompetitionMovie[];
}

interface AwardCategory {
  id: string;
  label: string;
  sharedCompetitionId?: string;
  editions: AwardEdition[];
}

interface Ceremony {
  name: string;
  primaryLabel: string;
  competitionLabel: AwardSeries["competitionLabel"];
}

interface AwardArchive extends Omit<Ceremony, "primaryLabel"> {
  categories: AwardCategory[];
}

// 부문별 명단을 가진 영화상은 첫 부문을 둘러보기와 저장의 대표 목록으로 쓴다.
const archives: AwardArchive[] = [
  { name: "골든글로브", competitionLabel: "후보작", categories: goldenGlobes },
  { name: "영국 아카데미 (BAFTA)", competitionLabel: "후보작", categories: bafta },
  { name: "일본 아카데미", competitionLabel: "후보작", categories: japanAcademy },
  { name: "부일영화상", competitionLabel: "후보작", categories: buil },
  { name: "애니 어워즈", competitionLabel: "후보작", categories: annie },
  { name: "선댄스 영화제", competitionLabel: "경쟁작", categories: sundance },
  { name: "부산국제영화제", competitionLabel: "경쟁작", categories: biff },
  { name: "부천국제판타스틱영화제", competitionLabel: "경쟁작", categories: bifan },
];

export const ceremonies: Record<string, Ceremony> = {
  oscars: { name: "아카데미", primaryLabel: "작품상", competitionLabel: "후보작" },
  "blue-dragon": { name: "청룡영화상", primaryLabel: "최우수작품상", competitionLabel: "후보작" },
  baeksang: { name: "백상예술대상 영화부문", primaryLabel: "작품상", competitionLabel: "후보작" },
  cannes: { name: "칸 영화제", primaryLabel: "황금종려상", competitionLabel: "경쟁작" },
  venice: { name: "베니스 영화제", primaryLabel: "황금사자상", competitionLabel: "경쟁작" },
  berlin: { name: "베를린 영화제", primaryLabel: "황금곰상", competitionLabel: "경쟁작" },
};

const legacyCategories: AwardCategory[] = [
  ...oscarCategories,
  ...koreanCategories,
  ...festivalCategories,
];

// 작품상은 기존 링크와 북마크 ID를 유지하고, 추가 부문은 그 ID에 부문명을 붙인다.
export const awardCategories: (AwardCategory & { primaryId: string })[] = legacyCategories.map(category => {
  const primaryId = Object.keys(ceremonies).find(id => category.id.startsWith(id + "-"));
  if (!primaryId) {
    throw new Error("영화상을 찾을 수 없는 부문입니다. " + category.id);
  }
  const sharedCompetitionId = ceremonies[primaryId].competitionLabel === "경쟁작" ? primaryId : undefined;
  return { ...category, primaryId, sharedCompetitionId };
});

for (const { name, competitionLabel, categories } of archives) {
  const [primary] = categories;
  ceremonies[primary.id] = { name, competitionLabel, primaryLabel: primary.label };
  for (const category of categories) {
    awardCategories.push({ ...category, primaryId: primary.id });
  }
}

export function getEditionKey({ awardYear, awardEdition }: AwardEdition) {
  return awardEdition ? `${awardYear}-${awardEdition}` : String(awardYear);
}

const categoriesById = new Map(awardCategories.map(category => [category.id, category]));

export function findAwardCategory(id: string) {
  return categoriesById.get(id);
}

export function findCompetitionEdition(categoryId: string, key: string) {
  const category = findAwardCategory(categoryId);
  const edition = category?.editions.find(item => getEditionKey(item) === key);
  return edition?.items.some(movie => !movie.won) ? edition : undefined;
}

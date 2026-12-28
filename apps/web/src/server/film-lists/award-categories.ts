import "server-only";
import festivalCategories from "@/data/film-lists/categories/festivals.json";
import koreanCategories from "@/data/film-lists/categories/korea.json";
import oscarCategories from "@/data/film-lists/categories/oscars.json";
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
  editions: AwardEdition[];
}

interface Ceremony {
  name: string;
  primaryLabel: string;
  competitionLabel: AwardSeries["competitionLabel"];
}

export const ceremonies: Record<string, Ceremony> = {
  oscars: { name: "아카데미", primaryLabel: "작품상", competitionLabel: "후보작" },
  "blue-dragon": { name: "청룡영화상", primaryLabel: "최우수작품상", competitionLabel: "후보작" },
  baeksang: { name: "백상예술대상 영화부문", primaryLabel: "작품상", competitionLabel: "후보작" },
  cannes: { name: "칸 영화제", primaryLabel: "황금종려상", competitionLabel: "경쟁작" },
  venice: { name: "베니스 영화제", primaryLabel: "황금사자상", competitionLabel: "경쟁작" },
  berlin: { name: "베를린 영화제", primaryLabel: "황금곰상", competitionLabel: "경쟁작" },
};

const categories: AwardCategory[] = [
  ...oscarCategories,
  ...koreanCategories,
  ...festivalCategories,
];

// 작품상은 기존 링크와 북마크 ID를 유지하고, 추가 부문은 그 ID에 부문명을 붙인다.
export const awardCategories = categories.map(category => {
  const primaryId = Object.keys(ceremonies).find(id => category.id.startsWith(id + "-"));
  if (!primaryId) {
    throw new Error("영화상을 찾을 수 없는 부문입니다. " + category.id);
  }
  return { ...category, primaryId };
});

export function getEditionKey({ awardYear, awardEdition }: AwardEdition) {
  return awardEdition ? `${awardYear}-${awardEdition}` : String(awardYear);
}

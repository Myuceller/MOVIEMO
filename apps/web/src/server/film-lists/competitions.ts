import "server-only";
import competitions from "@/data/film-lists/competitions.json";
import type { AwardCompetition } from "@/types/list-discovery";
import { awardCategories, ceremonies, getEditionKey } from "./award-categories";

const editionsByAward: Record<string, Record<string, AwardCompetition>> = competitions;

function getPrimaryCompetition(listId: string, edition: string): AwardCompetition | null {
  if (!Object.hasOwn(editionsByAward, listId)) return null;
  const editions = editionsByAward[listId];
  return Object.hasOwn(editions, edition) ? editions[edition] : null;
}

export function getAwardCompetition(listId: string, key: string): AwardCompetition | null {
  const category = awardCategories.find(item => item.id === listId);
  if (!category) return getPrimaryCompetition(listId, key);
  const edition = category.editions.find(item => getEditionKey(item) === key);
  if (!edition) return null;

  if (ceremonies[category.primaryId].competitionLabel === "후보작") {
    if (edition.items.every(movie => movie.won)) return null;
    return { source: edition.source, items: edition.items };
  }

  // 영화제는 본경쟁 명단을 공유한다. 원본의 최고상 표시를 바꾸면 다른 부문에도 남는다.
  const competition = getPrimaryCompetition(category.primaryId, key);
  if (!competition) return null;
  const winnerIds = new Set(edition.items.filter(movie => movie.won).map(movie => movie.movieId));
  const items = competition.items.map(movie => ({
    ...movie,
    won: winnerIds.has(movie.movieId) || undefined,
  }));
  items.sort((left, right) => Number(Boolean(right.won)) - Number(Boolean(left.won)));
  return { source: edition.source, items };
}

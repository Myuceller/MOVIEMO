import "server-only";
import competitions from "@/data/film-lists/competitions.json";
import type { AwardCompetition } from "@/types/list-discovery";
import { findAwardCategory, findCompetitionEdition, getEditionKey } from "./award-categories";

const editionsByAward: Record<string, Record<string, AwardCompetition>> = competitions;

function getPrimaryCompetition(listId: string, edition: string): AwardCompetition | null {
  if (!Object.hasOwn(editionsByAward, listId)) return null;
  const editions = editionsByAward[listId];
  return Object.hasOwn(editions, edition) ? editions[edition] : null;
}

export function getAwardCompetition(listId: string, key: string): AwardCompetition | null {
  const category = findAwardCategory(listId);
  if (!category) return getPrimaryCompetition(listId, key);
  const edition = category.editions.find(item => getEditionKey(item) === key);
  if (!edition) return null;

  if (!category.sharedCompetitionId) {
    if (edition.items.every(movie => movie.won)) return null;
    return { source: edition.source, items: edition.items };
  }

  // 선댄스 관객상처럼 특정 부문끼리만 명단을 공유한다. 원본의 수상 표시는 유지한다.
  const competition = findCompetitionEdition(category.sharedCompetitionId, key)
    ?? getPrimaryCompetition(category.sharedCompetitionId, key);
  if (!competition) return null;
  const winnerIds = new Set(edition.items.filter(movie => movie.won).map(movie => movie.movieId));
  const items = competition.items.map(movie => ({
    ...movie,
    won: winnerIds.has(movie.movieId) || undefined,
  }));
  items.sort((left, right) => Number(Boolean(right.won)) - Number(Boolean(left.won)));
  return { source: edition.source, items };
}

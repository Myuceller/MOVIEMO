import "server-only";
import competitions from "@/data/film-lists/competitions.json";
import type { AwardCompetition } from "@/types/list-discovery";

const editionsByAward: Record<string, Record<string, AwardCompetition>> = competitions;

export function getAwardCompetition(listId: string, edition: string): AwardCompetition | null {
  if (!Object.hasOwn(editionsByAward, listId)) return null;
  const editions = editionsByAward[listId];
  return Object.hasOwn(editions, edition) ? editions[edition] : null;
}

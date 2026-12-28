import type { DiscoveryList, DiscoveryOverview } from "@/types/list-discovery";

export const LIST_PREVIEW_SIZE = 3;

export function selectPreviewLists(overview: DiscoveryOverview) {
  const choices = [...overview.recommended, ...overview.curated, ...overview.members];
  const director = choices.find(list => list.kind === "director");
  const order = [choices[0], director, overview.members[0], ...choices];
  const unique = new Map<string, DiscoveryList>();
  for (const list of order) {
    if (list) unique.set(list.id, list);
    if (unique.size === LIST_PREVIEW_SIZE) break;
  }
  return [...unique.values()];
}

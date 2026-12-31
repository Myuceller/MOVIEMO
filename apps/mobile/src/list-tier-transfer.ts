import type { TierList, TierListContent, TierListSummary } from "@moviemo/types";
import { defaultListContainsGuestDraft } from "./list-model";
import { requestJson } from "./native-api";

export const tierSummariesPath = "/api/tier-lists?summary=1";
export const defaultTierPath = "/api/tier-lists/default";

export async function createTransferredTier(origin: string, token: string, content: TierListContent, creationKey?: string) {
  const summaries = await requestJson<TierListSummary[]>(origin, tierSummariesPath, token);
  const hasDefault = summaries.some(summary => summary.isDefault);
  const path = hasDefault ? "/api/tier-lists" : defaultTierPath;
  const saved = await requestJson<TierList>(origin, path, token, { method: "POST", body: content, creationKey });
  if (!hasDefault && !defaultListContainsGuestDraft(saved, content)) return null;
  return saved;
}

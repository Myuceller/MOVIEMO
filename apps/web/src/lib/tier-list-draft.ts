import type { TierList, TierListContent, TierListSummary } from "@/types/tier-list";

export type SavedTierListDraft = {
  draftList: TierListContent;
  activeList: TierList | null;
  guestDraftId?: string;
  storageKey?: string;
};

export function draftStorageKey(userId: string) {
  return `moviemo:tier-list-draft:${userId}`;
}

export function isPreviousTierDraft(
  activeList: TierList | null,
  summaries: TierListSummary[],
): boolean {
  if (!activeList) return false;
  const summary = summaries.find((list) => list.id === activeList.id);
  return !summary || summary.revision !== activeList.revision;
}

export function getTierListEditorDraft(
  list: TierList,
  drafts: SavedTierListDraft[],
): SavedTierListDraft {
  const currentDraft = drafts.find(({ activeList }) =>
    activeList?.id === list.id && activeList.revision === list.revision
  );
  if (currentDraft) return currentDraft;

  // 세션에 남은 이전 버전의 초안을 수정하거나 지우지 않도록 버전마다 따로 보관한다.
  const { title, visibility, ranks, items } = list;
  return {
    activeList: list,
    draftList: { title, visibility, ranks, items },
    storageKey: `${draftStorageKey(list.ownerId)}:${list.id}:${list.revision}`,
  };
}

export function buildTierListSaveRequest({
  activeList,
  draftList,
  isPreviousDraft,
  shouldCreateDefault,
}: {
  activeList: TierList | null;
  draftList: TierListContent;
  isPreviousDraft: boolean;
  shouldCreateDefault: boolean;
}) {
  if (isPreviousDraft) {
    return {
      path: "",
      method: "POST" as const,
      body: { ...draftList, visibility: "private" as const },
    };
  }
  if (activeList) {
    return {
      path: `/${activeList.id}`,
      method: "PUT" as const,
      body: { content: draftList, revision: activeList.revision },
    };
  }
  return { path: shouldCreateDefault ? "/default" : "", method: "POST" as const, body: draftList };
}

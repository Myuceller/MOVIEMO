import type { BoardDraft, ListKind, SavedBoard } from "./list-model";
import type { GuestTransfer } from "./list-guest-store";

export interface MemberDraft {
  key: string;
  copyKey?: string;
  kind: ListKind;
  boardId: string;
  revision?: number;
  conflicted: boolean;
  guestTransfer?: GuestTransfer;
  draft: BoardDraft;
}

export function retainDraft(drafts: MemberDraft[], next: MemberDraft) {
  return [next, ...drafts.filter(item => item.key !== next.key)];
}

export function resumeDraft(saved: MemberDraft, board: SavedBoard, userId: string | undefined) {
  if (board.ownerId !== userId || board.id !== saved.boardId) return;
  const conflicted = saved.conflicted || board.revision !== saved.revision;
  return { draft: saved.draft, conflicted };
}

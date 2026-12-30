import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useAuth } from "./auth";
import { retainDraft, type MemberDraft } from "./member-drafts";

interface DraftSession {
  drafts: MemberDraft[];
  retain: (next: MemberDraft) => void;
  discard: (key: string) => void;
}

const DraftContext = createContext<DraftSession | null>(null);

export function usePendingBoard(pending: boolean) {
  const { registerPendingBoard } = useAuth();
  useEffect(() => {
    if (pending) return registerPendingBoard();
  }, [pending, registerPendingBoard]);
}

// ArchiveSession 아래에 두어 계정이나 서버가 바뀌면 메모리의 초안도 함께 비운다.
export function MemberDraftProvider({ children }: { children: ReactNode }) {
  const [drafts, setDrafts] = useState<MemberDraft[]>([]);
  usePendingBoard(drafts.length > 0);
  function retain(next: MemberDraft) {
    setDrafts(previous => retainDraft(previous, next));
  }
  function discard(key: string) {
    setDrafts(previous => previous.filter(item => item.key !== key));
  }
  return <DraftContext.Provider value={{ drafts, retain, discard }}>{children}</DraftContext.Provider>;
}

export function useMemberDrafts() {
  const session = useContext(DraftContext);
  if (!session) throw new Error("MemberDraftProvider가 필요해요.");
  return session;
}

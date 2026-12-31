import type { DiscoveryList } from "@/types/list-discovery";

type CuratedKind = "director" | "award";

export function curatedListPath(kind: CuratedKind, id: string) {
  return kind === "director" ? `/directors/${id}` : `/awards/${id}`;
}

export function listDetailHref({ id, kind }: Pick<DiscoveryList, "id" | "kind">, saved: boolean) {
  if (saved) return "#saved-lists/" + id;
  if (kind === "member") return "#lists/" + id;
  return curatedListPath(kind, id);
}

export function readCuratedListId(pathname: string) {
  return /^\/(?:directors|awards)\/([a-z0-9-]{1,64})$/.exec(pathname)?.[1] ?? null;
}

export function readListLocation(hash: string, pathname = "/app") {
  const listId = readCuratedListId(pathname);
  if (listId && !hash) return { saved: false, listId };
  // 기존 공유 주소와 개인 저장 목록은 계속 같은 방식으로 연다.
  const match = /^#(lists|saved-lists)(?:\/([a-z0-9-]{1,64}))?$/.exec(hash);
  if (!match) return null;
  return { saved: match[1] === "saved-lists", listId: match[2] || null };
}

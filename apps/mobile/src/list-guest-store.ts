import type { ArchiveMovie } from "@moviemo/types";
import type { BoardDraft } from "./list-model";

interface DraftStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

const storageKey = "guest-tier-v1";

export function guestDraftScope(origin: string, project: string | undefined, anonymousId: string | undefined) {
  return JSON.stringify([storageKey, origin, project ?? null, anonymousId ?? null]);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isMovie(value: unknown): value is ArchiveMovie {
  if (!isRecord(value)) return false;
  return typeof value.id === "string" && !!value.id
    && typeof value.title === "string" && typeof value.originalTitle === "string"
    && typeof value.poster === "string" && typeof value.description === "string"
    && (value.year === null || Number.isInteger(value.year))
    && (value.runtime === null || Number.isFinite(value.runtime))
    && (value.director === null || typeof value.director === "string")
    && (value.rating === null || Number.isFinite(value.rating))
    && (value.source === "tmdb" || value.source === "sample")
    && Array.isArray(value.genres) && value.genres.every(genre => typeof genre === "string")
    && typeof value.detailLoaded === "boolean";
}

// 작성 도중에는 제목과 등급명이 비어 있을 수 있다. 리스트의 메모와 회원 정보는 복원하지 않는다.
function parseDraft(value: unknown): BoardDraft {
  const invalid = new Error("임시 저장한 티어표를 읽을 수 없어요.");
  if (!isRecord(value) || typeof value.title !== "string" || value.title.length > 60
    || !Array.isArray(value.items) || !Array.isArray(value.ranks) || !value.ranks.length || value.ranks.length > 20
    || (value.visibility !== "private" && value.visibility !== "friends" && value.visibility !== "public")) {
    throw invalid;
  }
  const rankIds = new Set<string>();
  const ranks = value.ranks.map((rank: unknown) => {
    if (!isRecord(rank) || typeof rank.id !== "string" || !rank.id || rankIds.has(rank.id)
      || typeof rank.name !== "string" || rank.name.length > 30) throw invalid;
    rankIds.add(rank.id);
    return { id: rank.id, name: rank.name };
  });
  const movieIds = new Set<string>();
  const items = value.items.map((item: unknown) => {
    if (!isRecord(item) || !isMovie(item.movie) || movieIds.has(item.movie.id)
      || (item.rankId !== null && (typeof item.rankId !== "string" || !rankIds.has(item.rankId)))) throw invalid;
    movieIds.add(item.movie.id);
    return { rankId: item.rankId, movie: item.movie, note: "" };
  });
  return { title: value.title, visibility: value.visibility, ranks, items, description: "" };
}

export function createGuestDraftStore(openStorage: (scope: string) => Promise<DraftStorage>) {
  let pending = Promise.resolve();
  // 지연된 저장이 버린 초안을 되살리거나 다음 화면에서 이전 버전을 읽지 않도록 순서대로 처리한다.
  function run<T>(scope: string, operation: (storage: DraftStorage) => Promise<T>) {
    const result = pending.then(() => openStorage(scope)).then(operation);
    pending = result.then(() => undefined, () => undefined);
    return result;
  }

  return {
    read(scope: string) {
      return run(scope, async storage => {
        const saved = await storage.getItem(storageKey);
        return saved === null ? null : parseDraft(JSON.parse(saved));
      });
    },
    write(scope: string, draft: BoardDraft) {
      return run(scope, storage => storage.setItem(storageKey, JSON.stringify(parseDraft(draft))));
    },
    discard(scope: string) {
      return run(scope, storage => storage.removeItem(storageKey));
    },
  };
}

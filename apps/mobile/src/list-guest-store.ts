import type { ArchiveMovie } from "@moviemo/types";
import type { BoardDraft } from "./list-model";

interface DraftStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

const storageKey = "guest-tier-v1";
const transferKey = "guest-tier-transfer-v1";

export type GuestTransfer = { scope: string; transferId: string };
export type TransferredDraft = { transfer: GuestTransfer; draft: BoardDraft };

export function guestTransferKey(transfer: GuestTransfer) {
  return JSON.stringify([transfer.scope, transfer.transferId]);
}

export function memberTransferScope(origin: string, project: string | undefined, userId: string) {
  return JSON.stringify([transferKey, origin, project ?? null, userId]);
}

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

async function readTransfers(storage: DraftStorage): Promise<TransferredDraft[]> {
  const raw = await storage.getItem(transferKey);
  if (!raw) return [];
  const snapshots: unknown = JSON.parse(raw);
  const invalid = new Error("계정에 연결한 초안을 읽지 못했어요.");
  if (!Array.isArray(snapshots)) throw invalid;
  return snapshots.map(snapshot => {
    if (!isRecord(snapshot) || !isRecord(snapshot.transfer)) throw invalid;
    const { scope, transferId } = snapshot.transfer;
    if (typeof scope !== "string" || typeof transferId !== "string") throw invalid;
    return { transfer: { scope, transferId }, draft: parseDraft(snapshot.draft) };
  });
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
        if (saved === null) return null;
        const source: unknown = JSON.parse(saved);
        return isRecord(source) && source.claimed === true ? null : parseDraft(source);
      });
    },
    write(scope: string, draft: BoardDraft, transferId?: string) {
      return run(scope, storage => storage.setItem(storageKey, JSON.stringify({ ...parseDraft(draft), transferId })));
    },
    discard(scope: string) {
      return run(scope, storage => storage.removeItem(storageKey));
    },
    // 계정에 원본을 먼저 보관해야 로그아웃한 뒤 다른 사람이 새 기기 초안을 써도 덮어쓰지 않는다.
    // 로그인 후의 추가 편집은 회원 편집기에만 남긴다.
    link(memberScope: string, transfer: GuestTransfer) {
      return run(memberScope, async storage => {
        const previous = await readTransfers(storage);
        const key = guestTransferKey(transfer);
        const alreadyLinked = previous.some(snapshot => guestTransferKey(snapshot.transfer) === key);
        const source = await openStorage(transfer.scope);
        const raw = await source.getItem(storageKey);
        const stored: unknown = raw && JSON.parse(raw);
        if (!isRecord(stored) || stored.claimed || stored.transferId !== transfer.transferId) {
          if (alreadyLinked) return;
          throw new Error("계정에 연결할 원본을 찾지 못했어요.");
        }
        if (!alreadyLinked) {
          const snapshot = { transfer, draft: parseDraft(stored) };
          await storage.setItem(transferKey, JSON.stringify([snapshot, ...previous]));
        }
        // 계정에 복사한 직후 기기 저장이 실패했다면 재시도 때 원본만 연결 완료로 표시한다.
        await source.setItem(storageKey, JSON.stringify({ ...stored, claimed: true }));
      });
    },
    // 같은 ID로 가입하거나 서버에서 병합 성공을 확인한 두 계정 사이에서만 호출한다.
    // 대상에 먼저 복사한다. 기록 중단 후 같은 인계를 반복해도 중복되지 않는다.
    moveToAccount(origin: string, project: string, sourceId: string, targetId: string) {
      const sourceScope = guestDraftScope(origin, project, sourceId);
      const previousScope = memberTransferScope(origin, project, sourceId);
      const targetScope = memberTransferScope(origin, project, targetId);
      return run(sourceScope, async source => {
        const raw = await source.getItem(storageKey);
        const value: unknown = raw ? JSON.parse(raw) : null;
        const previous = sourceId === targetId ? null : await openStorage(previousScope);
        const pendingCopies = previous ? await readTransfers(previous) : [];
        const unclaimed = isRecord(value) && !value.claimed;
        if (unclaimed) {
          if (typeof value.transferId !== "string") throw new Error("초안의 저장 요청 번호를 확인할 수 없어요.");
          pendingCopies.push({
            transfer: { scope: sourceScope, transferId: value.transferId },
            draft: parseDraft(value),
          });
        }
        if (!pendingCopies.length) return;
        const destination = await openStorage(targetScope);
        const existing = await readTransfers(destination);
        const byKey = new Map(existing.map(item => [guestTransferKey(item.transfer), item]));
        for (const copy of pendingCopies) byKey.set(guestTransferKey(copy.transfer), copy);
        await destination.setItem(transferKey, JSON.stringify([...byKey.values()]));
        if (unclaimed) await source.removeItem(storageKey);
        if (previous) await previous.removeItem(transferKey);
      });
    },
    recover(memberScope: string) {
      return run(memberScope, readTransfers);
    },
    complete(memberScope: string, transfer: GuestTransfer) {
      return run(memberScope, async storage => {
        // 오래 걸린 응답이 뒤늦게 도착해도 다음 초안의 원본이나 연결을 지우지 않는다.
        const previous = await readTransfers(storage);
        const key = guestTransferKey(transfer);
        const remaining = previous.filter(snapshot => guestTransferKey(snapshot.transfer) !== key);
        const wasLinked = previous.length !== remaining.length;
        const source = await openStorage(transfer.scope);
        const raw = await source.getItem(storageKey);
        const stored: unknown = raw && JSON.parse(raw);
        if (isRecord(stored) && stored.transferId === transfer.transferId && (!stored.claimed || wasLinked)) {
          await source.removeItem(storageKey);
        }
        if (!wasLinked) return;
        if (remaining.length) await storage.setItem(transferKey, JSON.stringify(remaining));
        else await storage.removeItem(transferKey);
      });
    },
  };
}

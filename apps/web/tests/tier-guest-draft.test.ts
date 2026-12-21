import assert from "node:assert/strict";
import { test } from "node:test";
import { movies } from "../src/data/movies";
import { normalizeMovie } from "../src/lib/archive-movies";
import { listStoredKeys, readStoredValue, removeStoredValue } from "../src/lib/browser-storage";
import { defaultListContainsGuestDraft, guestTierDraftReturnPath, isGuestTierDraftId, readGuestTierDraft, removeGuestTierDraft, saveGuestTierDraft } from "../src/lib/tier-guest-draft";
import { loginHref, safeAuthReturnPath } from "../src/lib/supabase/auth-return-path";
import type { TierList, TierListContent } from "../src/types/tier-list";

function createMemoryStorage() {
  const entries = new Map<string, string>();
  return {
    getItem(key: string) { return entries.get(key) ?? null; },
    setItem(key: string, value: string) { entries.set(key, value); },
    removeItem(key: string) { entries.delete(key); },
  };
}

const firstDraftId = "67107751-89b2-46b7-a3e1-b3179b5e801b";
const secondDraftId = "8e6901ab-fcbe-469b-9c2a-94b718cb20e0";
const draft: TierListContent = {
  title: "",
  visibility: "private",
  ranks: [{ id: "S", name: "" }, { id: "favorite", name: "인생 영화" }],
  items: [{ movie: normalizeMovie(movies[0]), rankId: "favorite" }],
};

test("게스트 초안은 작성 중인 빈 이름과 영화, 등급을 다른 탭에서도 복원한다", () => {
  const storage = createMemoryStorage();
  assert.equal(saveGuestTierDraft(storage, firstDraftId, draft), true);
  assert.deepEqual(readGuestTierDraft(storage, firstDraftId), draft);
  const anotherDraft = { ...draft, title: "다른 티어표" };
  assert.equal(saveGuestTierDraft(storage, secondDraftId, anotherDraft), true);
  assert.equal(removeGuestTierDraft(storage, firstDraftId), true);
  assert.equal(readGuestTierDraft(storage, firstDraftId), null);
  assert.deepEqual(readGuestTierDraft(storage, secondDraftId), anotherDraft);
});

test("기존 초안을 수정하고 삭제하면 이전 버전의 초안도 다시 나타나지 않는다", () => {
  const storage = createMemoryStorage();
  const previousKey = `scenelog:tier-guest-draft:${firstDraftId}`;
  const updatedDraft = { ...draft, title: "새 제목" };
  storage.setItem(previousKey, JSON.stringify(draft));
  assert.deepEqual(readGuestTierDraft(storage, firstDraftId), draft);
  assert.equal(saveGuestTierDraft(storage, firstDraftId, updatedDraft), true);
  assert.deepEqual(readGuestTierDraft(storage, firstDraftId), updatedDraft);
  assert.equal(removeGuestTierDraft(storage, firstDraftId), true);
  assert.equal(storage.getItem(previousKey), null);
  assert.equal(readGuestTierDraft(storage, firstDraftId), null);
});

test("세션의 구버전과 신규 초안을 계정별로 하나씩만 불러온다", () => {
  const storage = createMemoryStorage();
  const prefix = "moviemo:tier-list-draft:one";
  const previous = "scenelog:tier-list-draft:one";
  const other = "scenelog:tier-list-draft:one-more";
  const keys = [previous, other, `${previous}:new:1`, `${prefix}:new:1`, `${previous}:two`];
  for (const key of keys) storage.setItem(key, key);
  assert.deepEqual(listStoredKeys(keys, prefix), [prefix, `${prefix}:new:1`, `${prefix}:two`]);
  assert.equal(readStoredValue(storage, prefix), previous);
  assert.equal(readStoredValue(storage, `${prefix}:new:1`), `${prefix}:new:1`);
  removeStoredValue(storage, `${prefix}:new:1`);
  assert.equal(readStoredValue(storage, `${prefix}:new:1`), null);
  assert.equal(storage.getItem(other), other);
});

test("손상된 초안과 잘못된 식별자를 거부하며 원본을 지우지 않는다", () => {
  const storage = createMemoryStorage();
  const key = `scenelog:tier-guest-draft:${firstDraftId}`;
  storage.setItem(key, "{invalid");
  assert.equal(readGuestTierDraft(storage, firstDraftId), null);
  assert.equal(storage.getItem(key), "{invalid");
  storage.setItem(key, JSON.stringify({ ...draft, items: [{ movie: { id: "broken" }, rankId: "S" }] }));
  assert.equal(readGuestTierDraft(storage, firstDraftId), null);
  for (const invalidId of ["", "../other", "scenelog:tier-guest-draft:x", "67107751-89b2-16b7-a3e1-b3179b5e801b"]) {
    assert.equal(isGuestTierDraftId(invalidId), false);
    assert.equal(saveGuestTierDraft(storage, invalidId, draft), false);
    assert.equal(readGuestTierDraft(storage, invalidId), null);
    assert.equal(removeGuestTierDraft(storage, invalidId), false);
  }
});

test("브라우저 저장소가 차단되거나 가득 차도 예외 대신 실패를 반환한다", () => {
  const unavailableStorage = {
    getItem(): string | null { throw new Error("storage blocked"); },
    setItem(): void { throw new Error("storage full"); },
    removeItem(): void { throw new Error("storage blocked"); },
  };
  assert.equal(saveGuestTierDraft(unavailableStorage, firstDraftId, draft), false);
  assert.equal(readGuestTierDraft(unavailableStorage, firstDraftId), null);
  assert.equal(removeGuestTierDraft(unavailableStorage, firstDraftId), false);
});

test("로그인 복귀 주소는 같은 초안과 티어표 탭을 보존한다", () => {
  const returnPath = guestTierDraftReturnPath(firstDraftId);
  assert.ok(returnPath);
  const login = new URL(loginHref(returnPath), "https://moviemo.example");
  assert.equal(safeAuthReturnPath(login.searchParams.get("next")), returnPath);
  const returnUrl = new URL(returnPath, "https://moviemo.example");
  assert.equal(returnUrl.searchParams.get("collection"), "tier");
  assert.equal(returnUrl.searchParams.get("guestDraft"), firstDraftId);
  assert.equal(guestTierDraftReturnPath("../invalid"), null);
});

test("동시에 생긴 기본 표에 게스트의 이름과 영화 배치가 없으면 초안을 버리지 않는다", () => {
  const savedDraft = { ...draft, title: "내 티어표" };
  const savedList: TierList = { ...savedDraft, id: firstDraftId, isDefault: true, ownerId: "owner", ownerName: "이름", revision: 1, updatedAt: "2026-01-01" };
  const additionalMovie = { movie: { ...draft.items[0].movie, id: "extra" }, rankId: null };
  assert.equal(defaultListContainsGuestDraft({ ...savedList, items: [...savedList.items, additionalMovie] }, savedDraft), true);
  assert.equal(defaultListContainsGuestDraft({ ...savedList, ranks: [{ id: "S", name: "다른 이름" }] }, savedDraft), false);
  assert.equal(defaultListContainsGuestDraft({ ...savedList, items: [{ ...savedList.items[0], rankId: "S" }] }, savedDraft), false);
  assert.equal(defaultListContainsGuestDraft({ ...savedList, items: [] }, savedDraft), false);
});

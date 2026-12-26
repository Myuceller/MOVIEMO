import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildTierListSaveRequest,
  getTierListEditorDraft,
  isPreviousTierDraft,
} from "../src/lib/tier-list-draft";
import type { TierList } from "../src/types/tier-list";

const original: TierList = {
  id: "monthly",
  ownerId: "owner",
  ownerName: "관객",
  isDefault: false,
  updatedAt: "2026-12-01",
  revision: 1,
  title: "이달의 영화",
  visibility: "public",
  ranks: [{ id: "s", name: "최고" }],
  items: [],
};
const previousDraft = getTierListEditorDraft(original, []);
previousDraft.draftList.title = "이 탭의 초안";
const latest = { ...original, title: "다른 탭에서 수정", revision: 2 };
const summaries = [{ ...latest, movieCount: latest.items.length }];

test("다른 탭에서 수정한 최신본을 편집하면 이전 초안과 분리하고 최신 버전으로 저장한다", () => {
  const editor = getTierListEditorDraft(latest, [previousDraft]);
  assert.equal(editor.draftList.title, latest.title);
  assert.notEqual(editor.storageKey, previousDraft.storageKey);
  assert.equal(previousDraft.draftList.title, "이 탭의 초안");
  assert.equal(isPreviousTierDraft(editor.activeList, summaries), false);
  assert.deepEqual(buildTierListSaveRequest({
    ...editor,
    isPreviousDraft: false,
    shouldCreateDefault: false,
  }), {
    path: "/monthly",
    method: "PUT",
    body: { revision: 2, content: editor.draftList },
  });
});

test("이전 초안이나 삭제된 원본의 초안은 기존 공개 설정과 무관하게 비공개 사본으로 저장한다", () => {
  assert.equal(isPreviousTierDraft(original, summaries), true);
  assert.equal(isPreviousTierDraft(original, []), true);
  const copy = buildTierListSaveRequest({
    ...previousDraft,
    isPreviousDraft: true,
    shouldCreateDefault: false,
  });
  assert.deepEqual(copy, {
    path: "",
    method: "POST",
    body: { ...previousDraft.draftList, visibility: "private" },
  });
  assert.equal(previousDraft.draftList.visibility, "public");
});

test("같은 버전의 초안만 이어 쓰고 다른 티어표와 이전 형식의 보관 키를 구분한다", () => {
  const other = getTierListEditorDraft({ ...latest, id: "other" }, []);
  const current = {
    ...getTierListEditorDraft(latest, []),
    storageKey: "moviemo:tier-list-draft:owner:monthly",
  };
  const drafts = [previousDraft, other, current];
  assert.equal(getTierListEditorDraft(latest, drafts), current);
  assert.equal(getTierListEditorDraft(original, drafts), previousDraft);
  assert.notEqual(other.storageKey, current.storageKey);
});

test("새 티어표와 게스트의 기본 티어표 생성은 초안의 공개 범위를 유지한다", () => {
  assert.equal(isPreviousTierDraft(null, summaries), false);
  for (const shouldCreateDefault of [true, false]) {
    const request = buildTierListSaveRequest({
      activeList: null,
      draftList: previousDraft.draftList,
      isPreviousDraft: false,
      shouldCreateDefault,
    });
    assert.deepEqual(request, {
      path: shouldCreateDefault ? "/default" : "",
      method: "POST",
      body: previousDraft.draftList,
    });
  }
});

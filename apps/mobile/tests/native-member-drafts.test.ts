import assert from "node:assert/strict";
import { test } from "node:test";
import type { FilmList } from "@moviemo/types";
import { makeDraft } from "../src/list-model";
import { resumeDraft, retainDraft, type MemberDraft } from "../src/member-drafts";

const original: FilmList = {
  id: "film-list", title: "처음 제목", description: "", items: [], ownerId: "member",
  ownerName: "회원", visibility: "friends", revision: 2, updatedAt: "2026-12-29",
};
const saved: MemberDraft = {
  kind: "lists", boardId: original.id, key: "lists/film-list", revision: 2, conflicted: false,
  draft: { ...makeDraft(original), title: "고쳐 쓴 제목" },
};

test("여러 초안을 보관하고 같은 초안만 최신 편집 내용으로 교체한다", () => {
  const tiers: MemberDraft = { ...saved, kind: "tier-lists", boardId: "new", key: "new-tier" };
  const updated = { ...saved, draft: { ...saved.draft, title: "마지막 편집" } };
  const previous = [tiers, saved];
  assert.deepEqual(retainDraft(previous, updated), [updated, tiers]);
  assert.equal(previous[1].draft.title, "고쳐 쓴 제목");
});

test("소유자가 일치해야 복원하고 다른 곳에서 수정한 원본은 덮어쓰지 않는다", () => {
  assert.equal(resumeDraft(saved, original, "other"), undefined);
  assert.equal(resumeDraft(saved, { ...original, id: "other" }, "member"), undefined);
  assert.deepEqual(resumeDraft(saved, original, "member"), { draft: saved.draft, conflicted: false });
  assert.equal(resumeDraft(saved, { ...original, revision: 3 }, "member")?.conflicted, true);
  assert.equal(resumeDraft({ ...saved, conflicted: true }, original, "member")?.conflicted, true);
});

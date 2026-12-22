import assert from "node:assert/strict";
import { test } from "node:test";
import { buildCollectionViewUrl, readCollectionViewFromUrl } from "../src/lib/collection-navigation";

const availableViews = ["vhs", "lists", "tier"];

test("티어표에서 기록으로 이동하면 새로고침해도 기록을 열고 남은 초안을 보존한다", () => {
  const returnUrl = new URL("https://example.com/app?collection=tier&guestDraft=draft-id#collection");
  assert.equal(readCollectionViewFromUrl(returnUrl, availableViews), "tier");

  const recordsUrl = buildCollectionViewUrl(returnUrl, "vhs");
  assert.equal(readCollectionViewFromUrl(recordsUrl, availableViews), "vhs");
  assert.equal(recordsUrl.searchParams.has("collection"), false);
  assert.equal(recordsUrl.searchParams.get("guestDraft"), "draft-id");
  assert.equal(recordsUrl.hash, "#collection");
  assert.equal(returnUrl.searchParams.get("collection"), "tier");
});

test("내 리스트와 티어표에 다시 들어갈 때 선택한 탭을 URL에 반영한다", () => {
  const recordsUrl = new URL("https://example.com/app?guestDraft=draft-id#collection");
  const listsUrl = buildCollectionViewUrl(recordsUrl, "lists");
  assert.equal(readCollectionViewFromUrl(listsUrl, availableViews), "lists");

  const tierUrl = buildCollectionViewUrl(listsUrl, "tier");
  assert.equal(readCollectionViewFromUrl(tierUrl, availableViews), "tier");
  assert.equal(tierUrl.searchParams.get("guestDraft"), "draft-id");
});

test("존재하지 않거나 숨겨진 컬렉션 탭 주소는 기록으로 복원한다", () => {
  const url = new URL("https://example.com/app?collection=diary#collection");
  assert.equal(readCollectionViewFromUrl(url, availableViews), "vhs");
  assert.equal(readCollectionViewFromUrl(url, [...availableViews, "diary"]), "diary");
});

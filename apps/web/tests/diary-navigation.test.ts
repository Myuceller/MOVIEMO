import assert from "node:assert/strict";
import { test } from "node:test";
import { buildDiaryMonthUrl, readDiaryMonthFromUrl } from "../src/lib/diary-navigation";
import { authCallbackUrl, loginHref, workspaceAuthReturnPath } from "../src/lib/supabase/auth-return-path";

const origin = "https://moviemo.example";

test("이전 달의 달력을 보다가 로그인해도 선택한 달로 복귀한다", () => {
  const diaryUrl = new URL(`${origin}/app#diary`);
  const previousMonthUrl = buildDiaryMonthUrl(diaryUrl, "2026-11", "2026-12");
  const returnPath = workspaceAuthReturnPath(previousMonthUrl.hash, "vhs", "2026-11");
  const loginUrl = new URL(loginHref(returnPath), origin);
  const callbackUrl = new URL(authCallbackUrl(loginUrl));
  const destination = new URL(new URLSearchParams(callbackUrl.hash.slice(1)).get("next") ?? "", origin);
  assert.equal(destination.hash, "#diary");
  assert.equal(readDiaryMonthFromUrl(destination, "2026-12"), "2026-11");
});

test("이번 달을 선택하면 오래된 월을 주소에서 없애고 잘못된 월은 기본 월로 연다", () => {
  const oldMonthUrl = new URL(`${origin}/app?month=2026-11&collection=tier#diary`);
  const currentMonthUrl = buildDiaryMonthUrl(oldMonthUrl, "2026-12", "2026-12");
  assert.equal(currentMonthUrl.searchParams.has("month"), false);
  assert.equal(currentMonthUrl.searchParams.get("collection"), "tier");
  assert.equal(readDiaryMonthFromUrl(currentMonthUrl, "2026-12"), "2026-12");
  assert.equal(readDiaryMonthFromUrl(new URL(`${origin}/app?month=2026-99#diary`), "2026-12"), "2026-12");
  assert.equal(workspaceAuthReturnPath("#diary", "vhs", "2026-99"), "/app#diary");
});

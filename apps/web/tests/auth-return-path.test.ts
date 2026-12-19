import assert from "node:assert/strict";
import { test } from "node:test";
import { authCallbackUrl, loginHref, safeAuthReturnPath } from "../src/lib/supabase/auth-return-path";

const origin = "https://scenelog.example";
const listPath = "/lists/72b2cb82-e96c-44ee-a869-6717032326db";
const tierListPath = "/tier-lists/72b2cb82-e96c-44ee-a869-6717032326db";
const guestTierDraftPath = "/app?collection=tier&guestDraft=72b2cb82-e96c-44ee-a869-6717032326db#collection";

test("로그인 페이지와 PKCE 콜백이 공유 리스트와 티어리스트 등의 복귀 주소를 보존한다", () => {
  for (const destination of [listPath, tierListPath, `${tierListPath}?view=board#ranks`, guestTierDraftPath, "/app?movie=157336#discover", "/app?movie=grand-budapest#discover", "/app#diary"]) {
    const login = new URL(loginHref(destination), origin);
    assert.equal(safeAuthReturnPath(login.searchParams.get("next")), destination);
    const callback = new URL(authCallbackUrl(login));
    assert.equal(callback.origin + callback.pathname + callback.search, origin + "/auth/callback");
    callback.searchParams.set("code", "fixture-code");
    assert.equal(safeAuthReturnPath(new URLSearchParams(callback.hash.slice(1)).get("next")), destination);
  }
});

test("모달에서 시작한 인증은 현재 영화를 기억하며 일반 로그인은 앱으로 돌아간다", () => {
  const destination = "/app?movie=157336#friends";
  const callback = new URL(authCallbackUrl(new URL(destination, origin)));
  assert.equal(new URLSearchParams(callback.hash.slice(1)).get("next"), destination);
  assert.equal(authCallbackUrl(new URL("/login", origin)), origin + "/auth/callback");
  assert.equal(safeAuthReturnPath(null), "/app");
});

test("앱의 읽기 화면만 복귀 주소로 받아들이고 외부 주소·인증 페이지·우회 경로는 거부한다", () => {
  for (const accepted of ["/settings", "/movies/157336", "/films?query=SF", "/community"]) {
    assert.equal(safeAuthReturnPath(accepted), accepted);
  }
  for (const invalid of ["https://example.org/", "//example.org", "/\\example.org", "/app/../outside",
    "/%2Fexample.org", "/login?next=/app", "/auth/callback", "/lists/not-a-uuid", "/tier-lists/not-a-uuid",
    `${tierListPath}/../../outside`, `${tierListPath}\\@example.org`, `//example.org${tierListPath}`,
    "/movies/00", "/ap\np"]) {
    assert.equal(safeAuthReturnPath(invalid), "/app");
    assert.equal(authCallbackUrl(new URL("/login?" + new URLSearchParams({ next: invalid }), origin)), origin + "/auth/callback");
  }
});

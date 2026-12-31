import assert from "node:assert/strict";
import { test } from "node:test";
import { authCallbackUrl, loginHref, safeAuthReturnPath, workspaceAuthReturnPath } from "../src/lib/supabase/auth-return-path";

const origin = "https://moviemo.example";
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

test("탈퇴 화면으로 돌아갈 때는 확인 문구나 계정 정보가 없는 경로만 허용한다", () => {
  const login = new URL(loginHref("/account/delete"), origin);
  const callback = new URL(authCallbackUrl(login));
  assert.equal(new URLSearchParams(callback.hash.slice(1)).get("next"), "/account/delete");
  assert.equal(safeAuthReturnPath("/account/delete?user=other"), "/app");
  assert.equal(safeAuthReturnPath("/account/delete#confirm"), "/app");
});

test("모달에서 시작한 인증은 현재 영화를 기억하며 일반 로그인은 앱으로 돌아간다", () => {
  const destination = "/app?movie=157336#friends";
  const callback = new URL(authCallbackUrl(new URL(destination, origin)));
  assert.equal(new URLSearchParams(callback.hash.slice(1)).get("next"), destination);
  assert.equal(authCallbackUrl(new URL("/login", origin)), origin + "/auth/callback");
  assert.equal(safeAuthReturnPath(null), "/app");
});

test("작업 화면 헤더에서 로그인하면 현재 메뉴와 컬렉션 탭을 복귀 주소에 표시한다", () => {
  const groupHash = "#friends/groups/72b2cb82-e96c-44ee-a869-6717032326db/lists";
  const cases = [
    { hash: "#diary", collectionView: "tier", expected: "/app#diary" },
    { hash: "#friends", collectionView: "lists", expected: "/app#friends" },
    { hash: "#friends/user/member-1", collectionView: "lists", expected: "/app#friends/user/member-1" },
    { hash: groupHash, collectionView: "vhs", expected: `/app${groupHash}` },
    { hash: "#print", collectionView: "vhs", expected: "/app#print" },
    { hash: "#collection", collectionView: "vhs", expected: "/app#collection" },
    { hash: "#collection", collectionView: "tier", expected: "/app?collection=tier#collection" },
    { hash: "#collection", collectionView: "lists", expected: "/app?collection=lists#collection" },
  ];
  for (const { hash, collectionView, expected } of cases) {
    const returnPath = workspaceAuthReturnPath(hash, collectionView);
    assert.equal(returnPath, expected);
    const loginUrl = new URL(loginHref(returnPath), origin);
    assert.equal(loginUrl.searchParams.get("next"), expected);
    const callbackUrl = new URL(authCallbackUrl(loginUrl));
    assert.equal(new URLSearchParams(callbackUrl.hash.slice(1)).get("next"), expected);
  }
});

test("헤더 로그인 복귀 주소는 잘못된 탭·그룹이나 임의의 쿼리를 전파하지 않는다", () => {
  assert.equal(workspaceAuthReturnPath("#unknown", "tier"), "/app");
  assert.equal(workspaceAuthReturnPath("#friends/groups/invalid", "tier"), "/app#friends");
  assert.equal(workspaceAuthReturnPath("#collection", "tier&movie=157336"), "/app#collection");
  assert.equal(workspaceAuthReturnPath("#diary?movie=157336&action=record", "tier"), "/app");
});

test("앱의 읽기 화면만 복귀 주소로 받아들이고 외부 주소·인증 페이지·우회 경로는 거부한다", () => {
  for (const accepted of ["/settings", "/movies/157336", "/films?query=SF", "/people/guest_1", "/app?compose=1#discover"]) {
    assert.equal(safeAuthReturnPath(accepted), accepted);
  }
  for (const invalid of ["https://example.org/", "//example.org", "/\\example.org", "/app/../outside",
    "/%2Fexample.org", "/login?next=/app", "/auth/callback", "/lists/not-a-uuid", "/tier-lists/not-a-uuid",
    `${tierListPath}/../../outside`, `${tierListPath}\\@example.org`, `//example.org${tierListPath}`,
    "/people/../other", "/people/", "/movies/00", "/ap\np"]) {
    assert.equal(safeAuthReturnPath(invalid), "/app");
    assert.equal(authCallbackUrl(new URL("/login?" + new URLSearchParams({ next: invalid }), origin)), origin + "/auth/callback");
  }
});

test("기존 공개 기록 로그인 링크는 발견으로 이동하고 기록 작성을 선택하면 작성 화면으로 돌아간다", () => {
  for (const oldPath of ["/community", "/community?page=2#records"]) {
    const oldLogin = new URL("/login", origin);
    oldLogin.searchParams.set("next", oldPath);
    assert.equal(safeAuthReturnPath(oldPath), "/app");
    assert.equal(loginHref(oldPath), "/login");
    assert.equal(authCallbackUrl(oldLogin), origin + "/auth/callback");
  }

  const composePath = "/app?compose=1#discover";
  const login = new URL(loginHref(composePath), origin);
  const callback = new URL(authCallbackUrl(login));
  assert.equal(login.searchParams.get("next"), composePath);
  assert.equal(new URLSearchParams(callback.hash.slice(1)).get("next"), composePath);
});

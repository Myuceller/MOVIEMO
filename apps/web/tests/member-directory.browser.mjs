import assert from "node:assert/strict";

const origin = "http://127.0.0.1:4631";
const localAuth = "http://127.0.0.1:4628";
const storageKey = "sb-127-auth-token";
const token = "local-directory-fixture-only";
// An existing member who joined before the signup consent flow.
const user = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "member@example.invalid",
  created_at: "2026-01-01T00:00:00.000Z",
  app_metadata: {},
  user_metadata: {},
};
const invitation = { id: "00000000-0000-4000-8000-000000000077", name: "테스트 상영회", inviterName: "예시 친구" };
const group = {
  id: "00000000-0000-4000-8000-000000000078", name: "리스트 모임", ownerId: user.id,
  hasPhoto: false, hasPersonalPhoto: false,
};
const shares = Array.from({ length: 14 }, (_, index) => ({
  id: `fixture-${index}`, authorId: user.id, authorName: "테스트 관객", movie: null,
  listId: `list-${index}`, listTitle: `영화 모음 ${index + 1}`, listItemCount: 30, listPosters: [],
  createdAt: "2026-12-01T00:00:00Z", note: "", watchers: [],
}));
const sharedList = {
  id: shares.at(-1).listId, title: shares.at(-1).listTitle, ownerName: "테스트 관객", description: "",
  items: Array.from({ length: 30 }, (_, index) => ({
    movie: { id: String(index), title: `영화 ${index + 1}`, poster: "/images/poster-placeholder.svg", year: 2014 },
    note: "",
  })),
};

function directory(tab) {
  const names = {
    friends: ["예시 친구", ...Array.from({ length: 9 }, (_, index) => `친구 ${index + 2}`)],
    incoming: ["첫 요청", "둘째 요청"],
    outgoing: ["보낸 상대"],
  };
  const users = names[tab].map((displayName, index) => ({
    id: `fixture-${tab}-${index}`, displayName, avatarUrl: null, friendship: tab, canViewCollection: true,
  }));
  return { users, records: [], page: 1, hasNext: false };
}

async function readTop(page, selector, text) {
  const element = await page.waitForFunction((selector, text) =>
    Array.from(document.querySelectorAll(selector)).find(node =>
      node.textContent.trim() === text && node.getBoundingClientRect().height > 0
    ), { timeout: 7000 }, selector, text);
  return element.evaluate(async node => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(resolve));
    return node.getBoundingClientRect().top + scrollY;
  });
}

async function checkAccept(page, name, path, method, expected) {
  const response = page.waitForResponse(result =>
    result.url() === origin + path && result.request().method() === method, { timeout: 3000 });
  const click = page.evaluate(name => {
    const article = Array.from(document.querySelectorAll("main article")).find(item =>
      item.querySelector("strong")?.textContent === name);
    const buttons = Array.from(article.querySelectorAll("button:not(:disabled)"));
    if (!buttons.some(button => button.textContent === "거절")) throw new Error("Missing decline action");
    buttons.find(button => button.textContent === "수락").click();
  }, name);
  const [result] = await Promise.all([response, click]);
  assert.ok(result.ok());
  assert.deepEqual(JSON.parse(result.request().postData()), { action: "accept", ...expected });
}

async function checkSharedListNavigation(page) {
  const shareButton = `#group-share-${shares.at(-1).id}`;
  const groupButton = await page.waitForSelector('main [aria-label="내 그룹"] > button:has(strong)', { visible: true });
  await groupButton.evaluate(element => element.scrollIntoView({ block: "center", behavior: "instant" }));
  await groupButton.click();
  const listTab = await page.waitForSelector('main [aria-label="그룹 화면 메뉴"] ::-p-aria([name="리스트"][role="button"])');
  await listTab.click();
  const button = await page.waitForSelector(shareButton, { visible: true });
  const initialScrollY = await button.evaluate(element => {
    element.scrollIntoView({ block: "center", behavior: "instant" });
    return window.scrollY;
  });
  assert.ok(initialScrollY > 0);
  if (page.viewport().hasTouch) await button.tap();
  else await button.click();
  await readTop(page, "main h1", sharedList.title);
  assert.equal(await page.evaluate(() => scrollY), 0, "Opening a shared list starts at its title");

  async function checkReturnPosition() {
    await page.waitForSelector(shareButton, { visible: true });
    const position = await page.$eval(shareButton, element => ({
      scrollY, focused: element === document.activeElement,
    }));
    assert.ok(Math.abs(position.scrollY - initialScrollY) <= 1, "Restore the original list position");
    assert.ok(position.focused, "Focus returns to the opened share");
  }

  await page.goBack();
  await checkReturnPosition();
  await page.goForward();
  // The forward request fails once. Retrying should not create another history entry.
  await page.waitForSelector('main [role="alert"] button', { visible: true });
  await page.click('main [role="alert"] button');
  await readTop(page, "main h1", sharedList.title);
  await page.click('main ::-p-aria([name="리스트"][role="button"])');
  await checkReturnPosition();
}

// Local fixture build only. The caller supplies and then closes a fresh, isolated context.
export async function checkDelayedMemberDirectory(page, base) {
  assert.equal(new URL(base).href, origin + "/");
  assert.equal(page.url(), "about:blank");
  assert.notEqual(page.browserContext(), page.browser().defaultBrowserContext());
  assert.equal((await page.browserContext().pages()).length, 1);
  const summary = Promise.withResolvers();
  const incoming = Promise.withResolvers();
  const groups = Promise.withResolvers();
  const archive = Promise.withResolvers();
  let sharedListRequests = 0;
  let directoryModule;
  let heldScripts = 0;
  let friendsResponse;
  async function intercept(request) {
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();
    const headers = request.headers();
    const reject = () => request.abort("blockedbyclient");
    const json = body => request.respond({ contentType: "application/json", body: JSON.stringify(body),
      headers: { "access-control-allow-origin": origin, "cache-control": "no-store" } });
    if (headers.cookie || (headers.authorization && headers.authorization !== "Bearer " + token)) return reject();
    if (url.origin === localAuth && path === "/auth/v1/user") {
      if (method === "OPTIONS") return request.respond({ status: 204, headers: {
        "access-control-allow-origin": origin, "access-control-allow-methods": "GET",
        "access-control-allow-headers": "authorization, apikey, x-client-info, x-supabase-api-version",
      } });
      if (method === "GET") return json(user);
    }
    if (url.origin !== origin) return reject();
    if (!path.startsWith("/api/")) {
      if (method !== "GET" || headers.authorization) return reject();
      if (directoryModule && request.resourceType() === "script" && path.startsWith("/_next/static/")) {
        heldScripts += 1;
        await directoryModule.promise;
      }
      if (path === "/app" || /^\/(?:_next\/static|fonts|images)\//.test(path)) return request.continue();
      return request.respond({ status: 204 });
    }
    if (!headers.authorization) return reject();
    if (path === "/api/social" && method === "PUT") return json({ ok: true });
    if (path === "/api/groups" && method === "POST") return json({ ok: true });
    if (method !== "GET") return reject();
    if (path === "/api/archive") {
      await archive.promise;
      return json({ archive: { logs: [], catalog: [], watchlist: [] }, revision: 1 });
    }
    if (path === "/api/profile") return json({ id: user.id, displayName: "테스트 관객", avatarUrl: null, collectionVisibility: "private" });
    if (path === "/api/groups") {
      await groups.promise;
      if (url.searchParams.get("id") === group.id) {
        if (!url.searchParams.has("list")) {
          return json({ group, members: [{ id: user.id, name: "테스트 관객" }], shares, polls: [], pendingInvites: [] });
        }
        if (url.searchParams.get("list") !== sharedList.id) return reject();
        sharedListRequests += 1;
        if (sharedListRequests === 2) {
          return request.respond({ status: 503, contentType: "application/json", body: "{}" });
        }
        return json(sharedList);
      }
      return json({ groups: [{ ...group, memberCount: 1 }], invitations: [invitation] });
    }
    if (path !== "/api/social") return reject();
    if (url.searchParams.get("profile") === "fixture-friends-0") {
      const profile = { ...directory("friends").users[0], friendCount: 1, ratedCount: 0, reviewCount: 0 };
      return json({ profile, records: [], page: 1, hasNext: false });
    }
    const tab = url.searchParams.get("tab");
    if (tab === "summary") {
      if (friendsResponse) return json({ incomingRequests: 0, incomingGroupInvitations: 0 });
      await summary.promise;
      return json({ incomingRequests: 2, incomingGroupInvitations: 1 });
    }
    if (tab === "incoming") await incoming.promise;
    if (tab === "friends" && friendsResponse) await friendsResponse.promise;
    if (["friends", "incoming", "outgoing"].includes(tab)) return json(directory(tab));
    return reject();
  }

  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  page.on("request", intercept);
  const script = await page.evaluateOnNewDocument(({ origin, storageKey, token, user }) => {
    if (location.origin !== origin || window !== window.top || localStorage.length) return;
    localStorage.setItem(storageKey, JSON.stringify({
      access_token: token, refresh_token: "unused", token_type: "bearer", user,
      expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600,
    }));
  }, { origin, storageKey, token, user });
  try {
    await page.goto(origin + "/app#friends", { waitUntil: "domcontentloaded" });
    // 요청 수와 그룹 초대가 늦게 도착해도 친구를 먼저 표시한다.
    const friendTop = () => readTop(page, "main article strong", "예시 친구");
    const before = await friendTop();
    summary.resolve();
    const notice = 'main a[href="#friends/groups"]';
    await page.waitForSelector(notice, { visible: true });
    const notified = await friendTop();
    assert.ok(Math.abs(notified - before) <= 1, "Late requests moved the friend");

    const received = await page.waitForSelector('main ::-p-aria([role="button"][name="받은 요청 2"])');
    const sent = await page.waitForSelector('main ::-p-aria([role="button"][name="보낸 요청 1"])');
    for (const button of [received, sent]) {
      const reachable = await button.evaluate(element => {
        const rect = element.getBoundingClientRect();
        const target = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
        return rect.height >= 44 && rect.bottom <= innerHeight && element.contains(target);
      });
      assert.ok(reachable, "친구가 10명이어도 첫 화면에서 요청 버튼을 누를 수 있어야 합니다.");
    }
    await sent.click();
    await readTop(page, "main article strong", "보낸 상대");
    await page.waitForSelector('main ::-p-aria([role="button"][name="요청 취소"])', { visible: true });
    await received.click();
    assert.equal(await sent.evaluate(button => button.ariaPressed), "false");
    assert.equal(await page.$('main [aria-label="보낸 요청"]'), null);
    assert.equal(await page.$('main section[aria-label="내 친구"]'), null);
    const pendingRow = 'main [aria-label="받은 요청"][aria-busy="true"] [inert] > div > div';
    await page.waitForSelector(pendingRow, { visible: true });
    const pendingTopOfRow = await page.$eval(pendingRow, row => row.getBoundingClientRect().top);
    incoming.resolve();
    await readTop(page, "main article strong", "둘째 요청");
    const firstRow = 'main [aria-label="받은 요청"] article';
    const loadedTopOfRow = await page.$eval(firstRow, row => row.getBoundingClientRect().top);
    assert.ok(Math.abs(loadedTopOfRow - pendingTopOfRow) <= 1, "Loading requests moved the first row");
    await page.click('main ::-p-aria([role="button"][name="내 친구 10"])');
    assert.ok(Math.abs(await friendTop() - before) <= 1, "Switching back restores the friend list");
    await received.click();
    await readTop(page, "main article strong", "첫 요청");
    await checkAccept(page, "첫 요청", "/api/social", "PUT", { userId: "fixture-incoming-0" });
    await page.click(notice);
    const createTop = () => readTop(page, 'main [aria-label="내 그룹"] button', "＋ 새 그룹");
    const pending = await createTop();
    groups.resolve();
    await readTop(page, "main article strong", invitation.name);
    const ready = await createTop();
    assert.ok(Math.abs(ready - pending) <= 1, "Group invitation moved the create button");
    await checkAccept(page, invitation.name, "/api/groups", "POST", { groupId: invitation.id });
    await checkSharedListNavigation(page);
    await page.goto(origin + "/app#diary", { waitUntil: "domcontentloaded" });
    await page.waitForSelector('nav a[href="#diary"][aria-current="page"]');
    await page.waitForSelector('main[aria-busy="true"] h1', { visible: true });
    const footerTop = await page.$eval("footer", footer => footer.getBoundingClientRect().top + scrollY);
    assert.ok(footerTop >= page.viewport().height - 1, "The diary footer flashed above the fold");
    archive.resolve();
    await page.waitForSelector('main:not([aria-busy]) h1', { visible: true });

    // Start from a fresh workspace so the directory module isn't already loaded.
    await page.goto("about:blank");
    await page.setCacheEnabled(false);
    friendsResponse = Promise.withResolvers();
    await page.goto(origin + "/app#themes", { waitUntil: "domcontentloaded" });
    await readTop(page, "main button", "첫 영화 기록하기");
    directoryModule = Promise.withResolvers();
    await page.click('nav a[href="#friends"]');
    const menu = 'main [aria-label="친구와 그룹 메뉴"] button[aria-pressed="true"]';
    const skeleton = 'main [role="status"][aria-busy="true"][aria-label="친구 정보를 불러오는 중"]';
    await page.waitForSelector(skeleton, { visible: true });
    const menuTop = await readTop(page, menu, "친구");
    assert.ok(
      await page.$eval(menu, button => !button.disabled && !button.closest("[inert]")),
      "친구 목록 코드가 도착하기 전에도 실제 메뉴를 조작할 수 있어야 합니다.",
    );
    assert.ok(heldScripts > 0, "The friends menu appears before the directory code arrives");
    const search = 'main input[aria-label="공개 닉네임 검색"]';
    assert.equal(await page.$(search), null);
    const pendingTop = await page.$eval(skeleton, node => node.getBoundingClientRect().top);
    directoryModule.resolve();
    directoryModule = undefined;
    await page.waitForSelector(search, { visible: true });
    await page.waitForSelector(skeleton, { visible: true });
    const fetchingTop = await page.$eval(skeleton, node => node.getBoundingClientRect().top);
    assert.ok(Math.abs(fetchingTop - pendingTop) <= 1, "Cards stay aligned while the API is pending");
    // 친구 목록 응답 전에도 공개 범위 설정을 열 수 있다.
    const visibility = await page.waitForSelector("main button:has(> span > b)", { visible: true });
    assert.match(await visibility.evaluate(button => button.textContent), /내 기록 공개.*나만 보기/);
    await visibility.click();
    const selected = await page.waitForSelector('dialog[open] button[aria-pressed="true"] strong', { visible: true });
    assert.equal(await selected.evaluate(label => label.textContent), "나만 보기");
    await page.keyboard.press("Escape");
    await page.waitForSelector("dialog[open]", { hidden: true });
    assert.ok(Math.abs(await page.$eval(skeleton, node => node.getBoundingClientRect().top) - pendingTop) <= 1);
    friendsResponse.resolve();
    await friendTop();
    assert.ok(Math.abs(await readTop(page, menu, "친구") - menuTop) <= 1, "The friends menu stays in place");
    await page.click("main article button:has(strong)");
    await readTop(page, "main header h1", "예시 친구");
    assert.equal(new URL(page.url()).hash, "#friends/user/fixture-friends-0");
    assert.equal(await page.$(menu), null);
    await page.click("main [data-collapsed] > button:first-child");
    await friendTop();
    assert.equal(new URL(page.url()).hash, "#friends");
    return { friendTop: [before, notified], requestRowTop: [pendingTopOfRow, loadedTopOfRow], createGroupTop: [pending, ready], footerTop };
  } finally {
    directoryModule?.resolve();
    friendsResponse?.resolve();
    summary.resolve();
    incoming.resolve();
    groups.resolve();
    archive.resolve();
    await page.removeScriptToEvaluateOnNewDocument(script.identifier);
    await page.goto("about:blank");
    page.off("request", intercept);
    await page.setRequestInterception(false);
  }
}

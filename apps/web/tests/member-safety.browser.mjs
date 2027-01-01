// Run against the local member-fixture build used by scripts/quality/ux.mjs.
// From apps/web, run node tests/member-safety.browser.mjs. All pages use the isolated local server.
import assert from "node:assert/strict";
import { checkProfileRecordsLayout } from "./profile-records-layout.browser.mjs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const authOrigin = "http://127.0.0.1:4628";
const user = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "viewer@example.invalid",
  created_at: "2026-01-01T00:00:00Z",
  app_metadata: {},
  user_metadata: {},
};
const token = "local-safety-fixture-only";
const author = {
  id: "fixture-friend", displayName: "예시 친구", avatarUrl: null, collectionVisibility: "public",
  canViewCollection: true, friendship: "friends", ratedCount: 1, reviewCount: 1, friendCount: 1,
};
const record = {
  id: "sample-log", userId: author.id, displayName: author.displayName, avatarUrl: null,
  createdAt: "2026-12-22T12:00:00Z", rating: 4, review: "신고와 차단 확인용 감상", spoiler: false,
  movie: { id: "157336", title: "인터스텔라", year: 2014, genres: [], poster: "/images/interstellar.jpg" },
};
const profilePath = `/people/${author.id}`;
const reviewButton = 'button[aria-label$="기록 신고 또는 차단"]';
const historySection = 'section[aria-labelledby="safety-heading"]';

async function clickText(page, selector, text) {
  const button = await page.waitForFunction((selector, text) =>
    Array.from(document.querySelectorAll(selector)).find(node =>
      node.textContent.trim() === text && !node.disabled && node.getBoundingClientRect().height
    ), {}, selector, text);
  await button.asElement().click();
}

async function expectText(page, selector, text) {
  await page.waitForFunction((selector, text) =>
    document.querySelector(selector)?.textContent.includes(text), {}, selector, text);
}

function mockRequests(origin, member, landing) {
  const reports = [];
  const changes = [];
  let blocked = false;
  const unexpected = [];
  const feedReads = [];
  const headers = { "access-control-allow-origin": origin, "cache-control": "no-store" };

  async function intercept(request) {
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();
    const auth = request.headers().authorization;
    const reject = () => request.abort("blockedbyclient");
    const json = (body, status = 200) => request.respond({ status, headers,
      contentType: "application/json", body: JSON.stringify(body) });
    if (request.headers().cookie || (auth && auth !== "Bearer " + token)) return reject();
    if (url.origin === authOrigin && path === "/auth/v1/user") {
      if (method === "OPTIONS") return request.respond({ status: 204, headers: {
        ...headers, "access-control-allow-methods": "GET",
        "access-control-allow-headers": "authorization, apikey, x-client-info, x-supabase-api-version",
      } });
      if (member && method === "GET" && auth) return json(user);
    }
    if (url.origin !== origin) return reject();
    if (!path.startsWith("/api/")) {
      if (auth || method !== "GET") return reject();
      if (landing && ["/", "/app", "/login"].includes(path) &&
          (request.isNavigationRequest() || request.headers().rsc === "1")) {
        return request.continue();
      }
      if (["/app", profilePath, "/settings"].includes(path) && request.isNavigationRequest()) {
        return request.continue();
      }
      if (/^\/(?:_next\/static|fonts|images)\//.test(path)) return request.continue();
      return request.respond({ status: 204 });
    }

    if (landing && method === "GET" && !auth) {
      if (path === "/api/movies/login-posters") return json({ posters: [] });
      if (path === "/api/list-discovery" && url.searchParams.get("view") === "preview") {
        return json({ lists: [] });
      }
      if (path === "/api/movies") {
        return json({ data: [record.movie], pagination: { page: 1, totalPages: 1, totalResults: 1 } });
      }
    }
    if (path === "/api/public/social" && method === "GET") {
      if (url.searchParams.get("profile") !== author.id) unexpected.push("Missing profile");
      feedReads.push(Boolean(auth));
      return json({ profiles: blocked ? [] : [author], records: blocked ? [] : [record], page: 1, hasNext: false, nextCursor: null });
    }
    if (!member || !auth) {
      unexpected.push(method + " " + path);
      return reject();
    }
    if (method === "GET") {
      if (path === "/api/archive") return json({ archive: { logs: [], catalog: [], watchlist: [] }, revision: 1 });
      if (path === "/api/profile") return json({ id: user.id, displayName: "예시 관객", avatarUrl: null, collectionVisibility: "private" });
      if (path === "/api/social") {
        const tab = url.searchParams.get("tab");
        if (tab === "summary") return json({ incomingRequests: 0, incomingGroupInvitations: 0 });
        if (url.searchParams.get("profile") === author.id) {
          return json({ profile: author, records: [record], page: 1, hasNext: false });
        }
        return json({ users: tab === "friends" && !blocked ? [author] : [], records: [], page: 1, hasNext: false });
      }
      if (path === "/api/reports") return json({ reports });
      if (path === "/api/blocks") return json({ blocks: blocked ? [{ userId: author.id, displayName: author.displayName }] : [] });
    }
    if (method === "POST" && path === "/api/reports") {
      const body = JSON.parse(request.postData());
      changes.push({ method, path, body });
      const id = "report-" + (reports.length + 1);
      reports.push({ id, status: "pending", reason: body.reason, targetType: body.targetType, createdAt: record.createdAt });
      return json({ id }, 201);
    }
    if (path === "/api/blocks" && ["POST", "DELETE"].includes(method)) {
      changes.push({ method, path, body: JSON.parse(request.postData()) });
      blocked = method === "POST";
      return request.respond({ status: 204, headers });
    }
    unexpected.push(method + " " + path);
    return reject();
  }
  return { intercept, changes, feedReads, unexpected };
}

async function waitForDialog(page, selector) {
  await page.waitForSelector(selector, { visible: true });
  await page.$eval(selector, node => Promise.all(
    node.closest("dialog").getAnimations().map(animation => animation.finished),
  ).then(() => undefined));
}

async function checkReportAndBlock(page, origin, state, publicProfile) {
  if (!publicProfile) {
    await page.waitForSelector("main article button:has(strong)", { visible: true });
    await page.click("main article button:has(strong)");
    await page.waitForSelector('main button[aria-label$="회원 신고 또는 차단"]', { visible: true });
    assert.equal(new URL(page.url()).hash, `#friends/user/${author.id}`);
    await clickText(page, 'main section[aria-label="기록"] button', "전체 보기 ›");
  }
  await page.waitForSelector(reviewButton, { visible: true });
  await page.click(reviewButton);
  const form = "dialog[open] form";
  await waitForDialog(page, form + " select");
  assert.ok(await page.$(form + ' button[type="submit"]:disabled'));
  await page.select(form + " select", "privacy");
  await page.type(form + " textarea", "  fixture only  ");
  await page.click(form + ' button[type="submit"]');
  await expectText(page, 'dialog[open] [role="status"]', "신고를 접수했어요");
  assert.deepEqual(state.changes, [{ method: "POST", path: "/api/reports", body: {
    targetType: "review", targetUserId: author.id, targetId: record.id, reason: "privacy", details: "fixture only",
  } }]);

  const dialogButtons = "dialog[open] button";
  await clickText(page, dialogButtons, "이 회원 차단");
  await clickText(page, dialogButtons, "취소");
  assert.equal(state.changes.length, 1);
  await clickText(page, dialogButtons, "이 회원 차단");
  await clickText(page, dialogButtons, "차단하기");
  await page.waitForSelector("dialog[open]", { hidden: true });
  assert.deepEqual(state.changes.at(-1), { method: "POST", path: "/api/blocks", body: { userId: author.id } });
  if (publicProfile) {
    await expectText(page, ".public-profile-records", "아직 공개된 영화 기록이 없어요");
    assert.deepEqual(state.feedReads, [true, true]);
  } else {
    await page.waitForFunction(() => location.hash === "#friends");
    await page.waitForSelector("main article button:has(strong)", { hidden: true });
  }

  await page.goto(origin + "/settings", { waitUntil: "domcontentloaded" });
  await clickText(page, historySection + " button", "차단한 회원과 내 신고 확인");
  for (const text of [author.displayName, "기록 · 개인정보 노출", "검토 대기", "접수 번호 report-1"]) {
    await expectText(page, historySection, text);
  }
  await clickText(page, historySection + " button", "차단 해제");
  await expectText(page, historySection, "차단한 회원이 없어요.");
  await expectText(page, historySection, "접수 번호 report-1");
  assert.equal(state.changes.length, 3);
  assert.deepEqual(state.changes.at(-1), { method: "DELETE", path: "/api/blocks", body: { userId: author.id } });
  if (publicProfile) {
    await page.goto(origin + profilePath, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(reviewButton, { visible: true });
    assert.deepEqual(state.feedReads, [true, true, true]);
  }
}

async function checkLandingEntry(page, origin) {
  await page.goto(origin, { waitUntil: "domcontentloaded" });
  const headerLinks = await page.$$eval("header a", links => links.map(link => link.getAttribute("href")));
  assert.deepEqual(headerLinks, ["/", "/login"]);
  assert.equal(await page.$('main a[href^="/films"], main a[href^="/community"]'), null);
  await page.locator('main a[href="/app"]').click();
  await page.waitForSelector('section[aria-labelledby="discover-title"] article button', { visible: true });
  assert.equal(new URL(page.url()).pathname, "/app");
  assert.equal(await page.$("dialog[open]"), null);

  await page.goto(origin, { waitUntil: "domcontentloaded" });
  await expectText(page, 'main a[href="/login"]', "로그인하기");
  await page.locator('main a[href="/login"]').click();
  await page.waitForSelector('input[autocomplete="current-password"]', { visible: true });
  assert.equal(page.url(), origin + "/login");
  await page.locator('button:has(strong) ::-p-text(회원가입)').click();
  await page.waitForSelector('input[name="nickname"]', { visible: true });
}

export async function checkMemberSafety(page, origin, { member, publicProfile = false, landing = false, profileLayout = false }) {
  assert.ok(/^http:\/\/127\.0\.0\.1:\d+$/.test(origin));
  assert.equal(page.url(), "about:blank");
  assert.notEqual(page.browserContext(), page.browser().defaultBrowserContext());
  const state = mockRequests(origin, member, landing);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(8000);
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  if (!profileLayout) page.on("request", state.intercept);
  if (member) {
    await page.evaluateOnNewDocument(({ origin, token, user }) => {
      if (location.origin !== origin || window !== window.top || localStorage.length) return;
      localStorage.setItem("sb-127-auth-token", JSON.stringify({
        access_token: token, refresh_token: "unused", token_type: "bearer", user,
        expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600,
      }));
    }, { origin, token, user });
  }
  try {
    if (profileLayout) {
      await checkProfileRecordsLayout(page, origin + profilePath, state.intercept);
      assert.deepEqual(state.unexpected, []);
      assert.deepEqual(errors, []);
      return;
    }
    if (landing) {
      await checkLandingEntry(page, origin);
      assert.deepEqual(state.unexpected, []);
      assert.deepEqual(state.changes, []);
      assert.deepEqual(errors, []);
      return;
    }
    await page.goto(origin + (publicProfile ? profilePath : "/app#friends"), { waitUntil: "domcontentloaded" });
    if (member) {
      await checkReportAndBlock(page, origin, state, publicProfile);
    } else if (publicProfile) {
      await page.waitForSelector('.public-profile-records article a[href="/support#reports"][target="_blank"]', { visible: true });
      assert.equal(await page.$(reviewButton), null);
      assert.equal(await page.$('input[aria-label="공개 닉네임 검색"]'), null);
      assert.equal(await page.$("header nav"), null);
      await page.waitForSelector('header a[href="/login"]', { visible: true });
      const recordLink = await page.$eval('main a[href^="/login"]', link => link.href);
      assert.equal(new URL(recordLink).searchParams.get("next"), "/app?compose=1#discover");
      assert.deepEqual(state.feedReads, []);
      assert.deepEqual(state.changes, []);
    } else {
      await page.waitForSelector("main:not([aria-busy]) #guest-friends-title", { visible: true });
      assert.equal(await page.$("main article"), null);
      assert.deepEqual(state.feedReads, []);
      assert.deepEqual(state.changes, []);
    }
    assert.deepEqual(state.unexpected, []);
    assert.deepEqual(errors, []);
  } catch (error) {
    console.error({ unexpected: state.unexpected, errors, changes: state.changes, feedReads: state.feedReads,
      screen: await page.evaluate(() => document.body.innerText.slice(0, 700)) });
    throw error;
  }
}

// The public profile reads a guest snapshot during SSR. Never connect this runner to a database.
async function servePublicFixture() {
  process.env.DATABASE_URL = "";
  process.env.NEXT_TELEMETRY_DISABLED = "1";
  globalThis.moviemoPool = {
    async connect() {
      return {
        async query(sql, params) {
          assert.equal(params[0], author.id);
          if (sql.includes("SELECT directory.user_id AS id")) {
            return { rows: [{ ...author, shareRatings: true, shareReviews: true, counts: { ratedCount: 1, reviewCount: 1 } }] };
          }
          assert.match(sql, /SELECT l\.id, l\.user_id/);
          return { rows: [{ ...record, avatarPath: null }] };
        },
        release() {},
      };
    },
  };
  const { default: next } = await import("next");
  const app = next({ dev: false, hostname: "127.0.0.1" });
  await app.prepare();
  const server = createServer(app.getRequestHandler());
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  return {
    origin: "http://127.0.0.1:" + server.address().port,
    async close() {
      server.close();
      server.closeAllConnections();
      await app.close();
    },
  };
}

async function main() {
  const requireTools = createRequire(resolve(process.argv[2] || "../../.local/quality-tools", "package.json"));
  const requireLighthouse = createRequire(requireTools.resolve("lighthouse/package.json"));
  const { default: puppeteer } = await import(pathToFileURL(requireLighthouse.resolve("puppeteer-core")));
  const { getChromePath } = await import(pathToFileURL(requireLighthouse.resolve("chrome-launcher")));
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || getChromePath(), headless: true,
    args: ["--disable-background-networking", "--disable-component-update", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
  });
  let fixture;
  try {
    fixture = await servePublicFixture();
    const removedPage = await fetch(fixture.origin + "/community", { redirect: "manual", signal: AbortSignal.timeout(12000) });
    assert.equal(removedPage.status, 404);
    assert.doesNotMatch(await removedPage.text(), /id="public-records-title"/);
    console.log("PASS removed community page returns 404");
    for (const width of [1280, 390]) {
      for (const scenario of [
        { member: false, landing: true },
        { member: true, profileLayout: true },
        { member: false }, { member: true }, { member: false, publicProfile: true }, { member: true, publicProfile: true },
      ]) {
        const context = await browser.createBrowserContext();
        try {
          const page = await context.newPage();
          await page.setViewport({ width, height: 850, isMobile: width < 500, hasTouch: width < 500 });
          await checkMemberSafety(page, fixture.origin, scenario);
          const screen = scenario.publicProfile ? "profile" : "friends";
          const fixtureName = scenario.landing ? "landing" : screen;
          console.log("PASS", width, scenario.profileLayout ? "profile layout" : fixtureName, scenario.member ? "member" : "guest");
        } finally {
          await context.close();
        }
      }
    }
  } finally {
    await browser.close();
    await fixture?.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}

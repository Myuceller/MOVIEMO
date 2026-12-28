import assert from "node:assert/strict";

const listId = "bong-joon-ho";
const listLinks = '[data-list-browser] a[href^="#lists/"]';
const listLink = `[data-list-browser] a[href="#lists/${listId}"]`;
const directorPages = 'nav[aria-label="감독별 장편 영화 페이지"]';
const moviePages = 'nav[aria-label="영화 목록 페이지"]';
const savedPages = 'nav[aria-label="저장한 리스트 페이지"]';
const savedLinks = '[data-list-browser] a[href^="#saved-lists/"]';
const savedLink = `a[href="#saved-lists/${listId}"]`;
const saveButton = '[data-list-detail] button[aria-label="리스트 저장"]';
const removeButton = '[data-list-detail] button[aria-label="리스트 저장 해제"]';
const parasiteTile = '[data-list-movie="496243"]';
const mickeyTile = '[data-list-movie="696506"]';
const authOrigin = "http://127.0.0.1:4628";
const token = "list-discovery-fixture-only";
const user = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "viewer@example.invalid",
  created_at: "2026-01-01T00:00:00Z",
  app_metadata: {},
  user_metadata: {},
};

async function withListPage(browser, base, viewport, check) {
  const { origin, hostname } = new URL(base);
  assert.ok(["127.0.0.1", "localhost"].includes(hostname), "Use the local test app");
  const context = await browser.createBrowserContext();
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    await page.setViewport(viewport);
    await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
    await page.setBypassServiceWorker(true);
    await page.setCacheEnabled(false);
    await page.setRequestInterception(true);
    await check(page, origin);
  } finally {
    await context.close();
  }
}

async function activate(page, selector) {
  const element = await page.waitForSelector(selector, { visible: true });
  await element.evaluate(node => node.scrollIntoView({ block: "center", behavior: "instant" }));
  if (page.viewport().hasTouch) await element.tap();
  else await element.click();
}

async function checkWidth(page, selector) {
  const widths = await page.$eval(selector, async section => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(resolve));
    return {
      page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      section: section.scrollWidth - section.clientWidth,
    };
  });
  assert.ok(widths.page <= 1 && widths.section <= 1,
    `${selector} overflows at ${page.viewport().width}px, ${JSON.stringify(widths)}`);
}

async function checkCompactCards(page, selector, expectedPosterCount) {
  await checkWidth(page, "[data-list-browser]");
  // 모션 줄이기에서도 보기 전환 직후 한 프레임 동안 기존 여백이 남을 수 있다.
  await page.$$eval(selector, async links => {
    const transitions = links.flatMap(link => link.closest("article").getAnimations({ subtree: true }));
    await Promise.allSettled(transitions.map(transition => transition.finished));
  });
  const cards = await page.$$eval(selector, links => links.map(link => {
    const card = link.closest("article");
    const title = link.querySelector("h3").getBoundingClientRect();
    const save = card.querySelector("button").getBoundingClientRect();
    const progress = link.lastElementChild.getBoundingClientRect();
    const bar = link.lastElementChild.lastElementChild.getBoundingClientRect();
    const posters = [...link.querySelectorAll("img")].map(image => image.getBoundingClientRect());
    function overlaps(first, second) {
      return first.left < second.right - 1 && first.right > second.left + 1 &&
        first.top < second.bottom - 1 && first.bottom > second.top + 1;
    }
    return {
      id: link.hash,
      visibleBar: bar.width >= progress.width - 1 && bar.height >= 6,
      count: posters.length,
      fits: card.scrollWidth <= card.clientWidth + 1 && title.width > 0 && !overlaps(title, save),
      stacked: posters.every((poster, index) => {
        const previous = posters[index - 1];
        if (poster.width <= 0 || overlaps(poster, title) || overlaps(poster, progress) || overlaps(poster, save)) {
          return false;
        }
        return !previous || (poster.left > previous.left && overlaps(poster, previous));
      }),
    };
  }));
  assert.ok(cards.length > 0, `No list cards for ${selector}`);
  for (const card of cards) {
    assert.equal(card.count, expectedPosterCount, card.id);
    assert.ok(card.fits, `Card overflows or title overlaps the save button on ${card.id}`);
    assert.ok(card.stacked, `Expected overlapping thumbnails clear of the caption and save button on ${card.id}`);
    assert.ok(card.visibleBar, `Missing full-width progress bar on ${card.id}`);
  }
}

async function checkDirectorPage(page, expectedCount, expectedId) {
  await page.waitForSelector(`[data-list-browser] a[href="#lists/${expectedId}"]`, { visible: true });
  const links = await page.$$eval(listLinks, anchors => anchors.map(anchor => anchor.hash));
  const awards = ["oscars", "cannes", "venice", "berlin", "blue-dragon", "baeksang"];
  for (const id of awards) {
    assert.ok(links.includes("#lists/" + id), `Missing award list ${id}`);
  }
  assert.equal(links.length, expectedCount + awards.length);
  await checkCompactCards(page, listLinks, 3);
  return links;
}

async function checkMovieRows(page, expectedCount) {
  const widths = await page.$$eval("[data-list-movie]", rows => rows.map(row => {
    const poster = row.querySelector('img[loading="lazy"]');
    return poster?.getBoundingClientRect().width ?? 0;
  }));
  assert.equal(widths.length, expectedCount);
  assert.ok(widths.every(width => width >= 36 && width <= 60), `Unexpected row poster widths: ${widths}`);
}

async function checkAwardCategorySwitch(page, competitionRequests) {
  const isMobile = page.viewport().width <= 800;
  const navigation = 'nav[aria-label="시상 부문"]';
  const options = isMobile ? "dialog[open] " + navigation : navigation;
  if (isMobile) {
    await activate(page, '[data-list-detail] button[aria-haspopup="dialog"][aria-expanded="false"]');
  }
  await page.waitForSelector(options, { visible: true });
  await checkWidth(page, options);
  assert.equal(await page.$$eval(options + " a", links => links.length), 6);
  const requestCount = competitionRequests.length;
  await activate(page, options + ' a[href="#lists/oscars-adapted"]');
  const button = 'button[aria-label="2023년 아카데미 각색상 후보작 보기"]';
  await page.waitForSelector(button, { visible: true });
  assert.equal(await page.$eval('select[aria-label="수상 연대"]', select => select.value), "0");
  assert.equal(competitionRequests.length, requestCount);
  await checkWidth(page, "[data-list-detail]");
  await checkMovieRows(page, 12);
  await activate(page, button);
  await page.waitForSelector("dialog[open] li img", { visible: true });
  assert.equal(competitionRequests.at(-1), "/api/list-discovery/oscars-adapted/competitions/2023");
  assert.equal(await page.$$eval("dialog[open] li img", images => images.length), 5);
  assert.match(await page.$eval("dialog[open] li", item => item.innerText), /위민 토킹.*수상/s);
  await activate(page, 'dialog[open] button[aria-label="닫기"]');
  await page.waitForSelector("dialog[open]", { hidden: true });
}

// 비회원은 테스트 서버에서 실제 운영 목록을 읽고, 저장 요청은 서버에 전송하지 않는다.
export async function checkListDiscovery(browser, base, viewport) {
  await withListPage(browser, base, viewport, async (page, origin) => {
    const writes = [];
    const competitionRequests = [];
    const overviewResponses = [];
    function isPreviewRequest(request) {
      const url = new URL(request.url());
      return url.pathname === "/api/list-discovery" && url.searchParams.get("view") === "preview";
    }
    let holdPreview = true;
    page.on("response", response => {
      const url = new URL(response.url());
      if (url.pathname === "/api/list-discovery") {
        overviewResponses.push([url.searchParams.get("view"), response.status()]);
      }
    });
    let simulateEditionOutage = true;
    page.on("request", request => {
      const url = new URL(request.url());
      if (url.origin !== origin) return request.abort("blockedbyclient");
      if (holdPreview && isPreviewRequest(request)) return;
      if (url.pathname.includes("/competitions/")) {
        competitionRequests.push(url.pathname);
        if (simulateEditionOutage) {
          return request.respond({ status: 503, body: "" });
        }
      }
      if (request.method() === "GET") return request.continue();
      if (url.pathname.startsWith("/api/")) writes.push(url.pathname);
      return request.abort("blockedbyclient");
    });
    const previewRequest = page.waitForRequest(isPreviewRequest);
    await page.goto(origin + "/app#discover", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("[data-list-preview]", { visible: true });
    await page.$eval("[data-list-preview]", section => section.scrollIntoView({ block: "center", behavior: "instant" }));
    const previewHeight = () => page.$eval("[data-list-preview]", section => section.getBoundingClientRect().height);
    const loadingHeight = await previewHeight();
    const pending = await previewRequest;
    holdPreview = false;
    await pending.continue();
    await page.waitForSelector('[data-list-preview] article a[href^="#lists/"]', { visible: true });
    assert.ok(Math.abs(await previewHeight() - loadingHeight) <= 1, "Loading the preview keeps the catalog in place");
    assert.equal(await page.$$eval("[data-list-preview] article", cards => cards.length), 3);
    assert.deepEqual(overviewResponses, [["preview", 200]], "Preview should not download the directory");
    await checkWidth(page, "[data-list-preview]");
    await activate(page, '[data-list-preview] a[href="#lists"]');
    const firstPage = await checkDirectorPage(page, 12, listId);
    assert.deepEqual(overviewResponses, [["preview", 200], [null, 200]]);
    assert.ok(!firstPage.includes("#lists/tim-burton"));
    assert.match(await page.$eval(listLink, link => link.closest("article").innerText), /—%/);
    assert.equal(await page.$(listLink + " progress"), null, "Guests have no measured progress");
    assert.equal(await page.$(listLink + " .lucide-lock-keyhole"), null, "Public list cards do not show a lock");
    for (const [id, label, count] of [
      ["oscars", "아카데미 작품상", 10],
      ["blue-dragon", "청룡영화상 최우수작품상", 5],
      ["baeksang", "백상예술대상 영화부문 작품상", 5],
    ]) {
      const requestsBefore = competitionRequests.length;
      await activate(page, `[data-list-browser] a[href="#lists/${id}"]`);
      const button = `button[aria-label="2023년 ${label} 후보작 보기"]`;
      await page.waitForSelector(button, { visible: true });
      assert.equal(competitionRequests.length, requestsBefore, "No nomination data before opening the dialog");
      await activate(page, button);
      if (id === "oscars") {
        await page.waitForSelector('dialog[open] [role="alert"]', { visible: true });
        simulateEditionOutage = false;
        await activate(page, 'dialog[open] [role="alert"] button');
      }
      await page.waitForSelector("dialog[open] li img", { visible: true });
      await checkWidth(page, "dialog[open]");
      assert.equal(competitionRequests.at(-1), `/api/list-discovery/${id}/competitions/2023`);
      const widths = await page.$$eval("dialog[open] li img", images => images.map(image => image.offsetWidth));
      assert.equal(widths.length, count);
      assert.ok(widths.every(width => width >= 36 && width <= 60));
      await activate(page, 'dialog[open] button[aria-label="닫기"]');
      await page.waitForSelector("dialog[open]", { hidden: true });
      if (id === "oscars") {
        await page.select('select[aria-label="수상 연대"]', "1930");
        await activate(page, 'button[aria-label="1930년 제2회 아카데미 작품상 후보작 보기"]');
        await page.waitForSelector("dialog[open] li img", { visible: true });
        assert.match(await page.$eval("dialog[open] li", item => item.innerText), /브로드웨이 멜로디/);
        await activate(page, 'dialog[open] button[aria-label="닫기"]');
        await page.waitForSelector("dialog[open]", { hidden: true });
        await activate(page, 'button[aria-label="1930년 제3회 아카데미 작품상 후보작 보기"]');
        await page.waitForSelector("dialog[open] li img", { visible: true });
        assert.match(await page.$eval("dialog[open] li", item => item.innerText), /서부 전선 이상 없다/);
        await activate(page, 'dialog[open] button[aria-label="닫기"]');
        await page.waitForSelector("dialog[open]", { hidden: true });
        await checkAwardCategorySwitch(page, competitionRequests);
      }
      await activate(page, '[data-list-browser] a[href="#lists"]');
      await page.waitForSelector(listLink, { visible: true });
      assert.ok(overviewResponses.slice(2).every(([, status]) => status === 304),
        "Returning to an unchanged directory must not download the full response again");
    }
    await activate(page, '[data-list-browser] a[href="#lists/cannes"]');
    await page.waitForSelector('[data-list-movie="1401459"]');
    await checkWidth(page, "[data-list-detail]");
    assert.match(await page.$eval("[data-list-detail]", detail => detail.innerText), /79편/);
    await checkMovieRows(page, 12);
    await activate(page, 'button[aria-label="2026년 칸 황금종려상 경쟁작 보기"]');
    await page.waitForSelector("dialog[open] li");
    assert.equal(await page.$$eval("dialog[open] li", movies => movies.length), 22);
    await activate(page, 'dialog[open] button[aria-label="닫기"]');
    await page.waitForSelector("dialog[open]", { hidden: true });
    await page.waitForSelector(moviePages, { visible: true });
    await page.select('select[aria-label="영화 목록 페이지 바로가기"]', "7");
    await page.waitForSelector('[data-list-movie="131836"]', { visible: true });
    await checkMovieRows(page, 7);
    await page.select('select[aria-label="수상 연대"]', "1990");
    await page.waitForSelector('[data-list-movie="11489"]', { visible: true });
    await checkMovieRows(page, 12);
    await activate(page, 'button[aria-label="포스터 보기"]');
    await page.waitForSelector('[data-list-detail] button[aria-label="포스터 보기"][aria-pressed="true"]');
    const largePosters = await page.$$eval("[data-list-movie] img", images =>
      images.map(image => image.getBoundingClientRect().width));
    assert.equal(largePosters.length, 12);
    assert.ok(largePosters.every(width => width > 60));
    await activate(page, 'button[aria-label="목록 보기"]');
    await page.waitForSelector('[data-list-detail] button[aria-label="목록 보기"][aria-pressed="true"]');
    await checkMovieRows(page, 12);
    await page.select('select[aria-label="수상 연대"]', "0");
    await page.waitForSelector('[data-list-movie="1401459"]', { visible: true });
    await activate(page, '[data-list-browser] a[href="#lists"]');
    await activate(page, directorPages + ' button[aria-label="다음 페이지"]');
    const secondPage = await checkDirectorPage(page, 12, "quentin-tarantino");
    await activate(page, directorPages + ' button[aria-label="3페이지"]');
    const thirdPage = await checkDirectorPage(page, 6, "tim-burton");
    assert.equal(new Set([...firstPage, ...secondPage, ...thirdPage]).size, 36);
    const search = '[data-list-browser] input[type="search"]';
    await page.waitForSelector(search);
    await page.focus(search);
    await page.keyboard.sendCharacter("각본상");
    const screenplay = '[data-list-browser] a[href="#lists/blue-dragon-screenplay"]';
    await page.waitForSelector(screenplay, { visible: true });
    assert.equal(await page.$$eval(listLinks, links => links.length), 6);
    await activate(page, screenplay);
    await activate(page, 'button[aria-label="2023년 청룡영화상 각본상 후보작 보기"]');
    await page.waitForSelector("dialog[open] li img", { visible: true });
    assert.match(await page.$eval("dialog[open] li", item => item.innerText), /다음 소희.*수상/s);
    await activate(page, 'dialog[open] button[aria-label="닫기"]');
    await page.waitForSelector("dialog[open]", { hidden: true });
    await activate(page, '[data-list-browser] a[href="#lists"]');
    await activate(page, '[data-list-browser] button[aria-label="리스트 검색어 지우기"]');
    await page.focus(search);
    await page.keyboard.sendCharacter("미야자키하야오");
    const miyazaki = '[data-list-browser] a[href="#lists/hayao-miyazaki"]';
    await page.waitForSelector(miyazaki, { visible: true });
    assert.equal(await page.$$eval(listLinks, anchors => anchors.length), 1);
    await activate(page, miyazaki);
    await page.waitForSelector('[data-list-movie="129"]', { visible: true });
    await activate(page, '[data-list-browser] a[href="#lists"]');
    await page.waitForSelector(miyazaki, { visible: true });
    assert.equal(await page.$eval(search, field => field.value), "미야자키하야오");
    await checkCompactCards(page, miyazaki, 3);
    const thumbnailWidth = await page.$eval(miyazaki + " img", image => image.offsetWidth);
    await activate(page, '[data-list-browser] button[aria-label="포스터 보기"]');
    await page.waitForSelector('[data-list-browser] button[aria-label="포스터 보기"][aria-pressed="true"]');
    const posterWidths = await page.$$eval(miyazaki + " img", images => images.map(image => image.offsetWidth));
    assert.equal(posterWidths.length, 4);
    assert.ok(posterWidths.every(width => width > thumbnailWidth), "Poster view should enlarge covers");
    await activate(page, '[data-list-browser] button[aria-label="목록 보기"]');
    await page.waitForSelector('[data-list-browser] button[aria-label="목록 보기"][aria-pressed="true"]');
    await checkCompactCards(page, miyazaki, 3);
    await activate(page, '[aria-label="리스트 검색어 지우기"]');
    assert.deepEqual(await checkDirectorPage(page, 12, listId), firstPage);
    await page.keyboard.sendCharacter("Spielberg");
    await page.waitForSelector('[data-list-browser] a[href="#lists/steven-spielberg"]', { visible: true });
    await page.waitForSelector(miyazaki, { hidden: true });
    await activate(page, '[aria-label="리스트 검색어 지우기"]');
    await activate(page, listLink);
    await page.waitForSelector(parasiteTile, { visible: true });
    await checkWidth(page, "[data-list-detail]");
    await activate(page, saveButton);
    const title = await page.waitForSelector("dialog[open] [data-modal-title]", { visible: true });
    assert.equal(await title.evaluate(node => node.textContent.trim()), "로그인하고 기록을 남겨보세요");
    assert.deepEqual(writes, [], "Guests must log in before saving a list");
  });
}

function createMemberFixture(origin) {
  const headers = { "access-control-allow-origin": origin, "cache-control": "no-store" };
  const movieDefaults = {
    poster: "/images/poster-placeholder.svg", source: "tmdb", genres: [], description: "",
    director: "봉준호", runtime: null, detailLoaded: true,
  };
  const watched = { ...movieDefaults, id: "496243", title: "기생충", year: 2019 };
  const unseen = { ...movieDefaults, id: "696506", title: "미키 17", year: 2025 };
  const list = {
    id: listId, title: "봉준호 감독의 영화들", kind: "director", description: "",
    ownerName: "무비모", itemCount: 2, watchedCount: 1, likedCount: 1, saved: false,
    posters: [watched, unseen].map(({ id, title, poster }) => ({ id, title, poster })),
  };
  // 새로 저장하는 리스트를 포함해 13개가 되도록 기존 저장 목록을 채운다.
  const previouslySaved = Array.from({ length: 12 }, (_, index) => ({
    ...list,
    id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    title: `저장한 영화 리스트 ${index + 1}`,
    kind: "member",
    saved: true,
  }));
  const items = [
    { movie: watched, note: "", watched: true, rating: 4.5 },
    { movie: unseen, note: "", watched: false, rating: null },
  ];
  const logs = [1, 2].map(day => ({
    id: `log-${day}`, movieId: watched.id, rating: 4.5, watchedOn: `2026-04-0${day}`,
    createdAt: `2026-04-0${day}T12:00:00Z`, review: "", spoiler: false, themes: {},
  }));
  const writes = [];
  const directoryStatuses = [];
  function intercept(request) {
    const url = new URL(request.url());
    const method = request.method();
    const { authorization, cookie } = request.headers();
    const reject = () => request.abort("blockedbyclient");
    const json = body => request.respond({ headers, contentType: "application/json", body: JSON.stringify(body) });
    if (cookie || (authorization && authorization !== "Bearer " + token)) return reject();
    if (url.origin === authOrigin && url.pathname === "/auth/v1/user") {
      if (method === "OPTIONS") return request.respond({ status: 204, headers: {
        ...headers, "access-control-allow-methods": "GET",
        "access-control-allow-headers": "authorization, apikey, x-client-info, x-supabase-api-version",
      } });
      if (method === "GET" && authorization) return json(user);
    }
    if (url.origin !== origin) return reject();
    if (!url.pathname.startsWith("/api/")) {
      if (method !== "GET" || authorization) return reject();
      return request.continue();
    }
    // 회원 API와 로그인 요청은 로컬 서버에도 전송하지 않는다.
    if (!authorization) return reject();
    if (method !== "GET") {
      const body = JSON.parse(request.postData() || "null");
      writes.push({ method, path: url.pathname, body });
      if (method !== "PUT" || url.pathname !== `/api/list-discovery/${listId}/saved`) return reject();
      list.saved = body.saved;
      return json({ saved: list.saved });
    }
    switch (url.pathname) {
      case "/api/list-discovery": {
        if (url.searchParams.get("view") === "preview") return json({ lists: [list] });
        const etag = list.saved ? '"saved"' : '"initial"';
        const responseHeaders = { ...headers, etag };
        if (request.headers()["if-none-match"] === etag) {
          directoryStatuses.push(304);
          return request.respond({ status: 304, headers: responseHeaders });
        }
        directoryStatuses.push(200);
        const saved = list.saved ? [list, ...previouslySaved] : previouslySaved;
        return request.respond({ headers: responseHeaders, contentType: "application/json",
          body: JSON.stringify({ curated: [list], members: [], saved, recommended: [] }) });
      }
      case `/api/list-discovery/${listId}`:
        return json({ ...list, items });
      case "/api/archive":
        return json({ archive: { logs, catalog: [watched], watchlist: [] }, revision: 1 });
      case "/api/archive/discovery":
        return json({ watchedRatings: [[watched.id, 4.5]], watchlistIds: [], revision: 1, reviewCount: 0, firstWatchedMovies: [watched] });
      case "/api/profile":
        return json({ id: user.id, displayName: "테스트 관객", avatarUrl: null, collectionVisibility: "private" });
      case "/api/social":
        return json({ incomingRequests: 0, incomingGroupInvitations: 0 });
      case "/api/lists":
        return json([]);
      default:
        return reject();
    }
  }
  return { writes, directoryStatuses, intercept };
}

export async function checkMemberListDiscovery(browser, base, viewport) {
  await withListPage(browser, base, viewport, async (page, origin) => {
    const fixture = createMemberFixture(origin);
    page.on("request", fixture.intercept);
    await page.evaluateOnNewDocument(({ origin, token, user }) => {
      if (location.origin !== origin || window !== window.top || localStorage.length) return;
      localStorage.setItem("sb-127-auth-token", JSON.stringify({
        access_token: token, refresh_token: "unused", token_type: "bearer", user,
        expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600,
      }));
    }, { origin, token, user });
    await page.goto(origin + "/app#lists", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(listLink, { visible: true });
    assert.match(await page.$eval(listLink, link => link.closest("article").innerText), /50%/);
    await activate(page, listLink);
    await page.waitForSelector(parasiteTile, { visible: true });
    await activate(page, '[data-list-browser] a[href="#lists"]');
    await page.waitForSelector(listLink, { visible: true });
    assert.deepEqual(fixture.directoryStatuses, [200, 304], "Recheck the member's directory before reuse");
    await activate(page, listLink);
    await page.waitForSelector(parasiteTile, { visible: true });
    const progress = await page.$eval("[data-list-detail] progress", node => [node.value, node.max]);
    assert.deepEqual(progress, [1, 2], "Two viewings of the same movie count once");
    assert.equal(await page.$eval("[data-list-detail] progress", node => node.getAttribute("aria-valuetext")),
      "2편 중 1편 관람, 50%");
    assert.match(await page.$eval("[data-list-detail]", detail => detail.innerText), /50%/);
    const unseen = await page.waitForFunction(() =>
      [...document.querySelectorAll("[data-list-detail] button")].find(button =>
        button.textContent.trim().startsWith("안 본 영화")));
    await unseen.asElement().click();
    await page.waitForSelector(parasiteTile, { hidden: true });
    await page.waitForSelector(mickeyTile, { visible: true });
    assert.deepEqual(await page.$eval("[data-list-detail] progress", node => [node.value, node.max]), [1, 2],
      "Filtering the movies must preserve progress for the full list");
    await activate(page, saveButton);
    await page.waitForSelector(removeButton + '[aria-pressed="true"]', { visible: true });
    await activate(page, '[data-list-browser] a[href="#lists"]');
    await page.waitForSelector('[data-list-browser] article button[aria-pressed="true"]', { visible: true });
    assert.deepEqual(fixture.directoryStatuses, [200, 304, 200], "Saving changes the next directory response");

    // 컬렉션을 새로 열어 서버 응답을 기준으로 목록이 복원되는지 확인한다.
    await page.goto(origin + "/app?collection=lists#collection", { waitUntil: "domcontentloaded" });
    await activate(page, 'a[href="#saved-lists"]');
    await page.waitForSelector(savedLink, { visible: true });
    await checkWidth(page, "main");
    await checkCompactCards(page, savedLinks, 2);
    assert.equal(await page.$$eval(savedLinks, links => links.length), 12);
    assert.match(await page.$eval(savedLink, link => link.closest("article").innerText), /50%/);
    await activate(page, savedPages + ' button[aria-label="다음 페이지"]');
    await page.waitForSelector(savedLink, { hidden: true });
    assert.equal(await page.$$eval(savedLinks, links => links.length), 1);
    await activate(page, savedPages + ' button[aria-label="이전 페이지"]');
    await activate(page, savedLink);
    await activate(page, removeButton);
    await page.waitForSelector(saveButton + '[aria-pressed="false"]', { visible: true });
    assert.deepEqual(fixture.writes, [true, false].map(saved => ({
      method: "PUT", path: `/api/list-discovery/${listId}/saved`, body: { saved },
    })), "Saving a list leaves the movie watchlist and logs unchanged");
  });
}

// 회원이 공개를 취소한 뒤 탭으로 돌아오면 권한을 재확인하는 동안에도 메모를 숨긴다.
export async function checkWithdrawnList(browser, base, viewport) {
  await withListPage(browser, base, viewport, async (page, origin) => {
    const id = "00000000-0000-4000-8000-000000000002";
    const note = "처음 봤을 때 기억에 남은 장면";
    let withdrawn = false;
    const releaseAccessCheck = Promise.withResolvers();
    page.on("request", async request => {
      const url = new URL(request.url());
      if (url.origin !== origin || request.method() !== "GET") return request.abort("blockedbyclient");
      if (url.pathname !== "/api/list-discovery/" + id) return request.continue();
      if (withdrawn) {
        // visibilitychange와 focus로 여러 요청이 생겨도 모두 같은 권한 상태로 응답한다.
        await releaseAccessCheck.promise;
        return request.respond({ status: 404, contentType: "application/json",
          body: JSON.stringify({ error: { message: "목록을 열 수 없어요." } }) });
      }
      return request.respond({ contentType: "application/json", body: JSON.stringify({
        id, kind: "member", ownerName: "관객", title: "다시 보는 영화", description: "", saved: false,
        items: [{ movie: { id: "496243", title: "기생충", year: 2019, poster: "/images/poster-placeholder.svg" },
          note, watched: false, rating: null }],
      }) });
    });
    await page.goto(origin + "/app#lists/" + id, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(parasiteTile, { visible: true });
    assert.ok(await page.$eval(parasiteTile, (tile, text) => tile.innerText.includes(text), note));
    const otherTab = await page.browserContext().newPage();
    await otherTab.bringToFront();
    await page.waitForFunction(() => document.hidden, { polling: 100 });
    withdrawn = true;
    await page.bringToFront();
    await page.waitForSelector(parasiteTile, { hidden: true });
    assert.equal(await page.evaluate(text => document.body.innerText.includes(text), note), false);
    releaseAccessCheck.resolve();
    await page.waitForSelector('[data-list-browser] [role="alert"]', { visible: true });
    assert.equal(await page.evaluate(text => document.body.innerText.includes(text), note), false);
  });
}

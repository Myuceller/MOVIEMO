import assert from "node:assert/strict";

const token = "member-movie-fixture-only";
const user = {
  id: "00000000-0000-4000-8000-000000000001", email: "viewer@example.invalid",
  created_at: "2026-01-01T00:00:00Z", app_metadata: {}, user_metadata: {},
};
const unseen = {
  id: "157336", title: "인터스텔라", originalTitle: "Interstellar", year: 2014, source: "tmdb",
  genres: ["SF"], poster: "/images/poster-placeholder.svg", description: "", rating: 4.2,
};
const watched = { ...unseen, id: "496243", title: "기생충", originalTitle: "Parasite", year: 2019 };
const storedMovie = { ...watched, director: "봉준호", runtime: 132, detailLoaded: true };
const comparisonMovie = { ...storedMovie, id: "1255", title: "괴물" };
const ratedFilms = [
  { id: watched.id, title: watched.title, rating: 5, genres: watched.genres },
  { id: comparisonMovie.id, title: comparisonMovie.title, rating: 4, genres: comparisonMovie.genres },
];
const logs = [1, 2].map(day => ({
  id: `log-${day}`, movieId: watched.id, rating: 3 + day, watchedOn: `2026-04-0${day}`,
  createdAt: `2026-04-0${day}T12:00:00Z`, review: `${day}번째 관람 후기`, spoiler: false, themes: {},
}));

function createFixture(origin, { deferFirstDetail = false, tasteHero, initialWatchlist = [] } = {}) {
  const headers = { "access-control-allow-origin": origin, "cache-control": "no-store" };
  const archiveReads = [];
  const detailReads = [];
  const writes = [];
  const recordWrites = [];
  const movieLogs = [...logs];
  let revision = 7;
  let watchlist = initialWatchlist;
  let failFirstRecordRead = true;
  function intercept(request) {
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();
    const { authorization, cookie } = request.headers();
    const reject = () => request.abort("blockedbyclient");
    const json = (body, status = 200) => request.respond({
      status, headers, contentType: "application/json", body: JSON.stringify(body),
    });
    if (cookie || (authorization && authorization !== "Bearer " + token)) return reject();
    if (url.href === "http://127.0.0.1:4628/auth/v1/user") {
      if (method === "OPTIONS") return request.respond({ status: 204, headers: {
        ...headers, "access-control-allow-methods": "GET",
        "access-control-allow-headers": "authorization, apikey, x-client-info, x-supabase-api-version",
      } });
      if (method === "GET" && authorization) return json(user);
    }
    if (url.origin !== origin) return reject();
    if (!path.startsWith("/api/")) {
      return method === "GET" && !authorization ? request.continue() : reject();
    }

    // 인증·쓰기 요청은 테스트 서버에도 전달하지 않는다.
    if (path.startsWith("/api/archive") && !authorization) return reject();
    if (method !== "GET") {
      const body = JSON.parse(request.postData() || "null");
      if (method === "PUT" && path === "/api/archive/log") {
        recordWrites.push(body);
        const index = movieLogs.findIndex(log => log.id === body.log.id);
        // 다른 기기에서 변경한 직후 첫 재관람 저장만 충돌시킨다.
        if (recordWrites.length === 2) revision += 1;
        if (body.revision !== revision) return json({ error: { message: "기록 버전 불일치" } }, 409);
        if (index < 0) movieLogs.push(body.log);
        else movieLogs[index] = body.log;
        revision += 1;
        return json({ ...body, revision });
      }
      writes.push({ method, path, saved: body.saved, revision: body.revision, movieId: body.movie?.id ?? body.movieId });
      if (method !== "PUT" || path !== "/api/archive/watchlist") return reject();
      if (body.revision !== revision) return json({ error: { message: "기록 버전 불일치" } }, 409);
      revision += 1;
      watchlist = body.saved ? [unseen.id] : [];
      return json({ revision, movieId: unseen.id, saved: body.saved, removedMovie: !body.saved, movie: body.movie });
    }
    if (path.startsWith("/api/archive")) archiveReads.push(path + url.search);
    switch (path) {
      case "/api/profile":
        return json({ id: user.id, displayName: "검사 관객", avatarUrl: null, collectionVisibility: "private" });
      case "/api/social":
        return json({ incomingRequests: 0, incomingGroupInvitations: 0 });
      case "/api/archive/discovery":
        return json({
          revision, watchedRatings: ratedFilms.map(movie => [movie.id, movie.rating]),
          watchlistIds: watchlist, reviewCount: 2, firstWatchedMovies: [watched],
          hero: tasteHero ?? { cards: [], ratedFilms, ratedCount: ratedFilms.length, monthlyCount: 0, monthPosters: [] },
        });
      case "/api/archive/log":
        if (url.searchParams.get("movieId") !== watched.id) return reject();
        if (failFirstRecordRead) {
          failFirstRecordRead = false;
          return json({ error: { message: "관람 기록을 불러오지 못했어요." } }, 503);
        }
        return json({ revision, archive: { catalog: [storedMovie], logs: movieLogs, watchlist: [] } });
      case "/api/archive/rating-peers":
        return json({ peers: [{ movie: comparisonMovie, log: { ...logs[0], id: "peer", review: "비교할 감상" } }] });
      case "/api/archive":
        // 충돌 후 첫 전체 조회는 테스트가 입력 잠금을 확인한 다음 실패시킨다.
        if (archiveReads.filter(path => path === "/api/archive").length === 1) return;
        return json({ revision, archive: { catalog: [storedMovie, unseen], logs: movieLogs, watchlist } });
      case "/api/movies":
        return json({ data: [unseen, watched], pagination: { page: 1, totalPages: 1, totalResults: 2 } });
      case `/api/movies/${watched.id}`:
      case `/api/movies/${unseen.id}`:
        detailReads.push(path);
        // 첫 상세 응답은 창을 닫은 다음에 전달한다.
        if (deferFirstDetail && detailReads.length === 1 && path.endsWith("/" + unseen.id)) return;
        return json({ data: { ...unseen, director: "크리스토퍼 놀란", runtime: 169 } });
      case "/api/list-discovery":
        return json({ lists: [] });
      default:
        if (path.endsWith("/watch-providers")) {
          return json({ subscriptions: [], rentals: [], purchases: [], free: [], withAds: [], sourceUrl: null });
        }
        return reject();
    }
  }
  return { intercept, archiveReads, detailReads, writes, recordWrites, movieLogs };
}

async function activate(page, selector) {
  const element = await page.waitForSelector(selector, { visible: true });
  await element.evaluate(node => node.scrollIntoView({ block: "center", behavior: "instant" }));
  if (page.viewport().hasTouch) await element.tap();
  else await element.click();
}

async function closeMovie(page) {
  await activate(page, 'dialog[open] button[aria-label="닫기"]');
  await page.waitForFunction(() => !document.querySelector("dialog[open]") && !history.state?.moviemoMovie);
}

// 첫 방문에서 현재 빌드의 본문 파일을 찾고 회원 헤더의 두 버튼을 직접 사용한다.
async function checkMemberHeader(page, origin) {
  const fixture = createFixture(origin);
  const scripts = [];
  function collectScript(response) {
    if (response.request().resourceType() === "script" && response.url().startsWith(origin + "/_next/")) {
      scripts.push(response);
    }
  }
  page.on("request", fixture.intercept);
  page.on("response", collectScript);
  try {
    await page.goto(origin + "/app#discover", { waitUntil: "domcontentloaded" });
    await page.waitForSelector('button[aria-label="내 프로필 열기"]', { visible: true });
    await page.waitForFunction(() => document.querySelector("main")?.innerText.includes("검사 관객"));
    const extraFonts = await page.evaluate(async () => {
      await document.fonts.ready;
      return performance.getEntriesByType("resource")
        .map(entry => new URL(entry.name).pathname)
        .filter(path => path.startsWith("/fonts/ui/"));
    });
    assert.deepEqual(extraFonts, [], "회원 이름을 표시할 때 전체 UI용 글꼴을 추가로 받지 않아야 합니다.");

    await activate(page, 'button[aria-label="통합 검색 열기"]');
    const searchField = await page.waitForSelector('input[aria-label="영화,인물,유저 검색"]', { visible: true });
    const searchGroup = '[aria-label="검색 종류"]';
    const searchButtons = await page.$$(searchGroup + " button");
    assert.equal(searchButtons.length, 4);
    await activate(page, searchGroup + " button:last-child");
    await page.waitForSelector(searchGroup + ' button:last-child[aria-pressed="true"]');
    for (const control of [searchField, ...searchButtons]) {
      assert.ok(await control.evaluate(node => node.isConnected), "검색 종류를 바꿔도 입력창과 버튼을 유지합니다.");
    }
    await activate(page, 'button[aria-label="검색 닫기"]');
    await activate(page, 'button[aria-label="내 프로필 열기"]');
    await page.waitForSelector('dialog[open] [role="tabpanel"]:not([hidden])', { visible: true });
    assert.match(await page.$eval("dialog[open]", dialog => dialog.innerText), /검사 관객/);
    await activate(page, 'dialog[open] button[aria-label="닫기"]');
    await page.waitForSelector("dialog[open]", { hidden: true });
    assert.deepEqual(fixture.archiveReads, ["/api/archive/discovery"]);

    // 첫 전체 기록 응답은 보류된다. 일지 로딩 화면이 발견 본문을 다시 받지 않아야 한다.
    await activate(page, 'nav a[href="#diary"]');
    await page.waitForSelector('main[aria-busy="true"] h1 em', { visible: true });
    const sources = await Promise.all(scripts.map(response => response.text()));
    const workspaceScripts = scripts.filter((_, index) => sources[index].includes("discover-title"));
    assert.equal(workspaceScripts.length, 1, "Discovery and the diary placeholder reuse one workspace");
    assert.equal(sources.some(source => source.includes('("내 기록 공개 범위")')), false, "Visibility settings wait for account settings");
    assert.equal(sources.some(source => source.includes('"buildDiscoveryHero"')), false, "The overview skips local taste analysis");
    assert.equal(sources.some(source => source.includes("comment-body")), false, "The comment editor waits for a record or discussion");
    // 도전과제 목록에 한 번만 등장하는 고정 ID로 같은 파일 안에 복제된 경우도 확인한다.
    const achievementCopies = sources.flatMap(source => source.match(/["']small-cinema["']/g) ?? []);
    assert.equal(achievementCopies.length, 1, "Member entry and profile share one achievement catalog");
    const friendsMenu = scripts.find((_, index) => sources[index].includes('("친구와 그룹 메뉴")'));
    assert.ok(friendsMenu, "친구 목록보다 먼저 메뉴를 준비해야 합니다.");
    assert.ok(
      !sources.some(source => source.includes("public-records-title")),
      "회원 발견 화면에서는 공개 피드의 로딩 화면을 받지 않아야 합니다.",
    );
    const entryScript = scripts.find((_, index) => sources[index].includes("discovery-poster"));
    const authScripts = scripts.filter((_, index) => sources[index].includes("/token?grant_type=password"));
    assert.ok(entryScript, "Found the initial discovery script");
    assert.equal(authScripts.length, 1, "A saved session loads the auth SDK once");
    return {
      workspaceUrl: workspaceScripts[0].url(),
      entryUrl: entryScript.url(),
      authUrl: authScripts[0].url(),
      friendsMenuUrl: friendsMenu.url(),
    };
  } finally {
    page.off("response", collectScript);
    await page.goto("about:blank");
    page.off("request", fixture.intercept);
  }
}

async function openMemberDiscovery(page, origin, fixture, entryScripts) {
  const { entryUrl, authUrl, workspaceUrl, friendsMenuUrl } = entryScripts;
  // HTML이 먼저 그려지는 느린 네트워크를 재현한다.
  const allowScripts = Promise.withResolvers();
  page.on("request", async request => {
    if ([entryUrl, workspaceUrl, friendsMenuUrl].includes(request.url())) return;
    if (request.resourceType() === "script") await allowScripts.promise;
    return fixture.intercept(request);
  });
  const [entryRequest] = await Promise.all([
    page.waitForRequest(entryUrl),
    page.goto(origin + "/app#discover", { waitUntil: "domcontentloaded" }),
  ]);
  await page.waitForFunction(() => performance.getEntriesByName("first-contentful-paint", "paint").length > 0);

  const loadingMain = await page.waitForSelector('main[aria-busy="true"]');
  const discoveryTab = await page.waitForSelector('nav a[href="#discover"]');
  await discoveryTab.focus();

  // 앱 진입 스크립트를 보류해도 SDK는 받지만 개인 기록은 조회하지 않는다.
  const authResponse = page.waitForResponse(authUrl);
  allowScripts.resolve();
  assert.ok((await authResponse).ok());
  assert.deepEqual(fixture.archiveReads, []);

  // 본문과 친구 메뉴를 보류해도 인증된 회원의 요약은 먼저 도착해야 한다.
  const [friendsMenuRequest, workspaceRequest, overview] = await Promise.all([
    page.waitForRequest(friendsMenuUrl),
    page.waitForRequest(workspaceUrl),
    page.waitForResponse(origin + "/api/archive/discovery"),
    fixture.intercept(entryRequest),
  ]);
  assert.ok(overview.ok());
  assert.ok(
    await loadingMain.evaluate(main => main === document.querySelector('main[aria-busy="true"]')),
    "인증과 회원 요약 조회가 끝나도 기존 로딩 화면을 유지해야 합니다.",
  );
  assert.ok(
    await discoveryTab.evaluate(tab => tab === document.activeElement),
    "로딩 중 선택한 메뉴의 포커스를 유지해야 합니다.",
  );
  await fixture.intercept(workspaceRequest);

  // 친구 메뉴가 늦어도 발견 화면의 검색과 취향 분석은 먼저 열린다.
  await page.waitForSelector('main:not([aria-busy]) input[aria-label="영화 검색"]:enabled');
  await page.waitForSelector('main section[aria-label="나의 영화 취향 분석"] button[aria-controls]:enabled');
  await fixture.intercept(friendsMenuRequest);
}

async function checkMemberTasteCards(page, origin) {
  const insights = ["감독", "장르", "시대"].map((label, index) => ({
    id: ["director", "like", "decade"][index], label, name: ["봉준호", "드라마", "2000년대"][index],
    hue: 220, big: "4.5", sentence: label + "별 선호도를 확인했어요.",
    compare: { value: 4.5, base: 3, baseLabel: "평균", valueLabel: "내 별점" },
    films: [{ id: watched.id, title: watched.title, poster: watched.poster, rating: 5 }],
    totalFilmCount: 1, stats: [["내 별점", "★ 5.0"]],
  }));
  const cards = insights.map(card => ({ label: card.label, title: card.name, lines: [card.big] }));
  const fixture = createFixture(origin, {
    tasteHero: { cards, insights, ratedCount: 10, monthlyCount: 0, monthPosters: [] },
  });
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "no-preference" }]);
  page.on("request", fixture.intercept);
  try {
    await page.goto(origin + "/app#discover", { waitUntil: "domcontentloaded" });
    await activate(page, 'button[aria-label="내 취향 카드 보기"]');
    const first = '[data-taste-card="0"]';
    await page.waitForSelector(first, { visible: true });
    await page.$eval(first, card => {
      const animations = card.parentElement.getAnimations({ subtree: true });
      // The scroll-driven tilt never finishes. Only wait for the opening motion.
      return Promise.all(animations.filter(item => item.timeline === document.timeline).map(item => item.finished));
    });
    await page.waitForNetworkIdle();
    // 클릭이 끝나기 전에 사라지는 로딩 모달도 감지한다.
    const firstDialog = await page.evaluateHandle(() => {
      const result = {};
      const observer = new MutationObserver(() => {
        const dialog = document.querySelector('dialog[open], [role="dialog"]');
        if (!dialog) return;
        result.label = dialog.getAttribute("aria-label");
        observer.disconnect();
      });
      observer.observe(document.body, { childList: true, subtree: true, attributeFilter: ["open"] });
      return result;
    });
    await activate(page, first);
    const next = 'button[aria-label="다음 카드"]';
    await page.waitForSelector(next, { visible: true });
    assert.equal(
      await firstDialog.evaluate(result => result.label),
      insights[0].label,
      "A prepared card opens directly without a loading modal",
    );
    const buttonPosition = () => page.$eval(next, button => {
      const { left, top } = button.getBoundingClientRect();
      return { left, top };
    });
    const initial = await buttonPosition();
    for (const label of ["장르", "시대", "감독"]) {
      await activate(page, next);
      await page.waitForSelector(`[role="dialog"][aria-label="${label}"]`, { visible: true });
      assert.deepEqual(await buttonPosition(), initial, "Paging keeps the same arrow under the pointer");
      const motion = await page.$eval('[role="dialog"] [data-slide="next"]', content => {
        const style = getComputedStyle(content);
        return { animated: style.animationName !== "none", opacity: style.opacity };
      });
      assert.deepEqual(motion, { animated: true, opacity: "1" }, "Card content slides without disappearing");
    }
    await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
    await page.keyboard.press("ArrowLeft");
    await page.waitForSelector('[role="dialog"][aria-label="시대"] [data-slide="previous"]');
    assert.equal(await page.$eval('[data-slide="previous"]', node => getComputedStyle(node).animationName), "none");
    await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "no-preference" }]);
    await page.keyboard.press("Escape");
    await page.waitForSelector(first + ":focus");
    await page.keyboard.press("Escape");
    await page.waitForSelector("main [data-taste-deck-close]", { hidden: true });
    assert.deepEqual(fixture.archiveReads, ["/api/archive/discovery"]);
  } finally {
    await page.goto("about:blank");
    page.off("request", fixture.intercept);
    await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  }
}

async function checkMemberEarlyRatings(page, expectedFilms) {
  const trigger = 'main section[aria-label="나의 영화 취향 분석"] button[aria-controls][aria-expanded="false"]';
  await activate(page, trigger);
  const preview = 'main article[aria-label="내 기록"]';
  await page.waitForSelector(preview, { visible: true });
  const rows = await page.$$eval(preview + " li", items => items.map(item => item.innerText));
  assert.equal(rows.length, expectedFilms.length);
  for (const movie of expectedFilms) {
    const row = rows.find(text => text.includes(movie.title));
    assert.ok(row?.includes("★ " + movie.rating.toFixed(1)), movie.title + "의 회원 별점");
  }
  await activate(page, "main [data-taste-deck-close]");
  await page.waitForSelector(trigger, { visible: true });
}

async function checkMemberRecordGuide(page, origin) {
  const fixture = createFixture(origin);
  const search = 'dialog[open] input[aria-label="기록할 영화 검색"]';
  const waitForStep = step => page.waitForSelector(`[data-guide-step="${step}"][data-ready]`, { visible: true });

  async function openGuidedPicker() {
    await page.goto(origin + "/settings", { waitUntil: "domcontentloaded" });
    const launch = 'a[href="/app?guide=record"]';
    await page.waitForSelector(launch, { visible: true });
    assert.equal(await page.$eval(launch, link => link.innerText.trim()), "사용법 다시 보기");
    await activate(page, launch);
    await waitForStep("start");
    const home = new URL(page.url());
    assert.equal(home.pathname, "/app");
    assert.equal(home.searchParams.has("guide"), false, "Reloading the workspace must not restart the guide");
    await activate(page, 'main ::-p-aria([name="영화 기록하기"][role="button"])');
    await waitForStep("search");
  }

  page.on("request", fixture.intercept);
  try {
    await openGuidedPicker();
    await page.keyboard.press("Escape");
    await page.waitForSelector("[data-guide-step]", { hidden: true });
    assert.ok(await page.$(search), "Escape dismisses only the hint and keeps the movie picker open");
    assert.equal(await page.$("dialog[data-closing]"), null);

    await openGuidedPicker();
    await activate(page, search);
    await page.waitForSelector('[data-guide-step="search"]', { hidden: true });
    await page.keyboard.sendCharacter(unseen.title);
    await activate(page, 'dialog[open] button ::-p-text(인터스텔라)');
    await waitForStep("rate");
    await activate(page, 'dialog[open] [role="slider"][aria-label="내 별점"]');
    await waitForStep("save");
    assert.equal(fixture.recordWrites.length, 0, "Choosing a rating must not save the record");
    const readsBeforeSave = fixture.archiveReads.length;
    await activate(page, 'dialog[open] ::-p-aria([name="저장하기"][role="button"])');
    await page.waitForSelector("dialog[open], [data-guide-step]", { hidden: true });
    assert.equal(fixture.recordWrites.length, 1);
    const [record] = fixture.recordWrites;
    assert.equal(record.log.movieId, unseen.id);
    assert.equal(record.log.rating, 2.5, "The center of the actual slider selects 2.5 stars");
    assert.equal(record.revision, 7);
    assert.ok(fixture.archiveReads.slice(readsBeforeSave).includes("/api/archive/discovery"));
  } finally {
    await page.goto("about:blank");
    page.off("request", fixture.intercept);
  }
}

async function checkWatchlistLoading(page, origin) {
  const watchlist = [unseen.id];
  const fixture = createFixture(origin, { initialWatchlist: watchlist });
  page.on("request", fixture.intercept);
  try {
    await page.goto(origin + "/app#discover", { waitUntil: "domcontentloaded" });
    const heading = await page.waitForSelector("#discover-title");
    const [pending] = await Promise.all([
      page.waitForRequest(request => new URL(request.url()).pathname === "/api/archive"),
      activate(page, '#main button[aria-pressed]::-p-text(보고 싶은 영화)'),
    ]);
    assert.ok(await heading.evaluate(node => node.isConnected), "Loading saved movies keeps discovery mounted");
    const grid = 'section[aria-label="영화 목록"]';
    await page.waitForSelector(grid + '[aria-busy="true"] [data-skeleton]');
    await pending.respond({ contentType: "application/json", body: JSON.stringify({
      revision: 7, archive: { catalog: [storedMovie, unseen], logs, watchlist },
    }) });
    await page.waitForSelector(grid + ' button[aria-label="인터스텔라 기록 열기"]');
    assert.ok(await heading.evaluate(node => node.isConnected), "The response only replaces the grid");
  } finally {
    await page.goto("about:blank");
    page.off("request", fixture.intercept);
  }
}

export async function checkMemberMovie(browser, base, viewport) {
  const { origin, hostname } = new URL(base);
  assert.ok(["localhost", "127.0.0.1"].includes(hostname), "Use the local test app");
  const context = await browser.createBrowserContext();
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    await page.setViewport(viewport);
    await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
    await page.setBypassServiceWorker(true);
    await page.setCacheEnabled(false);
    await page.setRequestInterception(true);
    await page.evaluateOnNewDocument(({ origin, token, user }) => {
      if (location.origin !== origin || window !== window.top) return;
      localStorage.setItem("sb-127-auth-token", JSON.stringify({
        access_token: token, refresh_token: "unused", token_type: "bearer", user,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
      }));
    }, { origin, token, user });
    await checkMemberTasteCards(page, origin);
    await checkWatchlistLoading(page, origin);
    const entryScripts = await checkMemberHeader(page, origin);
    await checkMemberRecordGuide(page, origin);
    const fixture = createFixture(origin, { deferFirstDetail: true });
    await openMemberDiscovery(page, origin, fixture, entryScripts);
    await checkMemberEarlyRatings(page, ratedFilms);
    assert.equal(await page.$("[data-guide-step]"), null, "Opening the workspace normally skips the guide");
    assert.deepEqual(fixture.archiveReads, ["/api/archive/discovery"], "Rendering reuses the member overview");

    const openUnseen = 'article button[aria-label="인터스텔라 기록 열기"]';
    const detailPath = "/api/movies/" + unseen.id;
    const [pending] = await Promise.all([
      page.waitForRequest(request => new URL(request.url()).pathname === detailPath),
      activate(page, openUnseen),
    ]);
    await closeMovie(page);
    await pending.respond({ contentType: "application/json", body: JSON.stringify({
      data: { ...unseen, director: "늦은 응답", runtime: 169 },
    }) });
    await activate(page, openUnseen);
    await page.waitForSelector('dialog[open] textarea[aria-label="리뷰"]', { visible: true });
    assert.match(await page.$eval("dialog[open]", dialog => dialog.innerText), /크리스토퍼 놀란/);
    await closeMovie(page);

    const bookmark = 'article button[aria-label^="인터스텔라 보고 싶은 영화"]';
    for (const saved of [true, false, true]) {
      await activate(page, bookmark);
      await page.waitForSelector(bookmark + `[aria-pressed="${saved}"][aria-disabled="false"]`);
    }
    assert.deepEqual(fixture.writes, [true, false, true].map((saved, index) => ({
      method: "PUT", path: "/api/archive/watchlist", movieId: unseen.id, saved, revision: 7 + index,
    })));

    const openWatched = 'article button[aria-label="기생충 기록 열기"]';
    await activate(page, openWatched);
    await page.waitForFunction(() => document.body.innerText.includes("관람 기록을 불러오지 못했어요") &&
      !document.querySelector("dialog[open]") && !history.state?.moviemoMovie);
    await activate(page, openWatched);
    await page.waitForSelector('dialog[open] button[aria-current="true"]');
    const historyText = await page.$eval("dialog[open]", dialog => dialog.innerText);
    assert.match(historyText, /봉준호/);
    assert.match(historyText, /2번째 관람 후기/);
    await activate(page, 'dialog[open] button[aria-current="true"] + button');
    await page.waitForFunction(() => document.querySelector("dialog[open]").innerText.includes("1번째 관람 후기"));
    assert.deepEqual(fixture.detailReads, [detailPath, detailPath], "Stored details do not need a TMDB lookup");
    const movieHistory = "/api/archive/log?movieId=" + watched.id;
    assert.deepEqual(fixture.archiveReads, ["/api/archive/discovery", movieHistory, movieHistory]);

    // 오래된 회차를 수정해도 최신 회차와 원래 생성일을 유지한다.
    const review = 'dialog[open] textarea[aria-label="리뷰"]';
    const submit = 'dialog[open] button[type="submit"]';
    await activate(page, 'dialog[open] ::-p-aria([name="수정하기"][role="button"])');
    await activate(page, 'button[aria-label="괴물 4.0점 감상 비교"]');
    await page.waitForFunction(() => document.querySelector("dialog[open]").innerText.includes("비교할 감상"));
    await page.$eval(review, field => field.select());
    await page.keyboard.sendCharacter("첫 관람 수정");
    await activate(page, submit);
    await page.waitForFunction(() => !document.querySelector("dialog[open]") && !history.state?.moviemoMovie);
    assert.deepEqual(fixture.movieLogs, [{ ...logs[0], review: "첫 관람 수정" }, logs[1]]);
    assert.equal(fixture.archiveReads.at(-1), "/api/archive/discovery");
    assert.equal(fixture.archiveReads.includes("/api/archive"), false);

    await activate(page, openWatched);
    await activate(page, 'dialog[open] ::-p-aria([name="재관람 기록"][role="button"])');
    await page.waitForSelector(review);
    assert.equal(await page.$eval(review, field => field.value), "");
    await page.focus('dialog[open] [role="slider"][aria-label="내 별점"]');
    await page.keyboard.press("End");
    await page.focus(review);
    await page.keyboard.sendCharacter("재관람 초안");
    await activate(page, submit);
    await page.waitForFunction(() => document.querySelector("dialog[open]").innerText.includes("최신 기록 불러오기"));
    assert.equal(fixture.archiveReads.includes("/api/archive"), false);
    const [refreshRequest] = await Promise.all([
      page.waitForRequest(request => new URL(request.url()).pathname === "/api/archive"),
      activate(page, submit),
    ]);
    await page.waitForSelector(submit + ":disabled");
    assert.equal(await page.$eval(review, field => field.form.inert), true);
    await refreshRequest.respond({
      status: 503, contentType: "application/json", body: JSON.stringify({ error: { message: "최신본 조회 실패" } }),
    });
    await page.waitForFunction(() => document.querySelector("dialog[open]").innerText.includes("최신본 조회 실패"));
    assert.match(await page.$eval(submit, button => button.innerText), /최신 기록 불러오기/);
    await activate(page, submit);
    await page.waitForFunction(() => document.querySelector("dialog[open]").innerText.includes("최신 기록을 불러왔어요"));
    assert.equal(await page.$eval(review, field => field.value), "재관람 초안");
    assert.equal(fixture.recordWrites.length, 2, "Do not resubmit the draft without confirmation");
    await activate(page, submit);
    await page.waitForSelector("dialog[open]", { hidden: true });
    assert.deepEqual(fixture.recordWrites.map(body => body.revision), [10, 11, 12]);
    assert.equal(fixture.movieLogs.length, 3);
    assert.equal(fixture.movieLogs[2].review, "재관람 초안");
    assert.equal(fixture.archiveReads.filter(path => path === "/api/archive").length, 2);
    // 새로 받은 전체 기록은 기생충의 관람 세 건이다. 처음 받은 두 편 요약을 계속 표시하면 안 된다.
    await checkMemberEarlyRatings(page, [{ title: watched.title, rating: fixture.movieLogs[2].rating }]);
    assert.equal(fixture.archiveReads.filter(path => path === "/api/archive").length, 2, "Recalculating the card reuses the archive");
  } finally {
    await context.close();
  }
}

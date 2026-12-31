import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

// 번역 사전에도 버튼 이름이 있으므로 요소 ID, 번역 호출, 리소스 경로로 탭 코드를 구분한다.
export async function checkTabCodeLoading(page, base) {
  async function checkGuestLoginDestination(expectedPath) {
    const destination = await page.$eval('header a[href^="/login"]', link =>
      new URL(link.href).searchParams.get("next")
    );
    assert.equal(destination, expectedPath, "Guest login returns to the current tab");
  }

  const scripts = [];
  function collectScript(response) {
    if (response.request().resourceType() === "script" && response.url().startsWith(base.origin + "/_next/")) {
      scripts.push(response);
    }
  }
  async function countScriptsContaining(marker) {
    const sources = await Promise.all(scripts.map(response => response.text()));
    return sources.filter(source => source.includes(marker)).length;
  }

  await page.setCacheEnabled(false);
  page.on("response", collectScript);
  try {
    await page.goto(new URL("/app#collection", base).href, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('main:not([aria-busy]) input[aria-label="영화 기록 검색"]', { visible: true });
    const collectionHistoryId = "log-history-";
    await checkGuestLoginDestination("/app#collection");
    const figureLoader = "/glass-figure/glass-figure.js";
    assert.equal(await countScriptsContaining(collectionHistoryId), 1, "Direct entry and rendering share the collection code");
    assert.equal(await countScriptsContaining(figureLoader), 0, "Collection does not download the character loader");

    await page.locator('nav a[href="#discover"]').click();
    await page.waitForSelector("main button[aria-controls][aria-expanded=false]", { visible: true });
    await checkGuestLoginDestination("/app#discover");
    assert.equal(await countScriptsContaining(figureLoader), 1, "Switching to discovery loads the character once");
    assert.equal(await countScriptsContaining("data-appearance-picker"), 0, "Appearance controls stay on settings");
    assert.equal(await countScriptsContaining("/api/archive/discovery"), 0, "Guests skip the personal archive client");
    assert.equal(await countScriptsContaining('("다음 카드")'), 0, "Guests skip the personal taste detail controls");

    const publicFeedPath = "/api/public/social";
    assert.equal(await countScriptsContaining(publicFeedPath), 0, "Discovery does not load the public feed");
    await Promise.all([
      page.waitForResponse(response => new URL(response.url()).pathname === publicFeedPath),
      page.locator('nav a[href="#friends"]').click(),
    ]);
    await page.waitForSelector('.public-community:not(:has([role="status"], [role="alert"]))');
    await checkGuestLoginDestination("/app#friends");
    assert.equal(await countScriptsContaining(publicFeedPath), 1, "Friends loads one copy of the public feed");
    await page.locator('nav a[href="#collection"]').click();
    await page.waitForSelector('main input[aria-label="영화 기록 검색"]', { visible: true });
    assert.equal(await countScriptsContaining(collectionHistoryId), 1, "Returning to collection reuses its code");
    await checkBackMotion(page);
  } finally {
    page.off("response", collectScript);
  }
}

async function checkBackMotion(page) {
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "no-preference" }]);
  const transition = await page.evaluateHandle(() => {
    const result = {};
    function recordMotion(event) {
      if (location.hash !== "#friends" || !event.target.matches("main > [data-dir]")) return;
      const animation = event.target.getAnimations().find(item => item.animationName === event.animationName);
      if (!animation) return;
      result.frames = animation.effect.getKeyframes();
      result.scrollBehavior = getComputedStyle(document.documentElement).scrollBehavior;
      document.removeEventListener("animationstart", recordMotion);
    }
    document.addEventListener("animationstart", recordMotion);
    return result;
  });
  await page.goBack();
  await page.waitForSelector("#public-records-title");
  await page.waitForFunction(result => result.frames, {}, transition);
  const { frames, scrollBehavior } = await transition.jsonValue();
  assert.ok(frames.some(frame => frame.transform && frame.transform !== "none"), "Back still slides the incoming tab");
  assert.ok(frames.every(frame => Number(frame.opacity ?? 1) === 1), "Back never hides the whole tab");
  assert.equal(scrollBehavior, "auto", "Browser history restores the scroll position immediately");
  await transition.dispose();
}

// Collect entrance frames before tapping so the check also works on slow CI runners.
export async function checkTastePreview(page, base) {
  const trigger = 'main section[aria-label="나의 영화 취향 분석"] button[aria-controls][aria-expanded="false"]';
  const preview = 'main article[aria-label="취향 카드 예시"]';
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "no-preference" }]);
  await page.goto(new URL("/app#discover", base).href, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(trigger, { visible: true });
  const head = await page.$eval(trigger, async button => {
    await document.fonts.ready;
    const stage = document.getElementById(button.getAttribute("aria-controls")).parentElement;
    stage.scrollIntoView({ block: "center", behavior: "instant" });
    const bounds = stage.getBoundingClientRect();
    return { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height * .2 };
  });
  const positions = await page.evaluateHandle(selector => {
    const samples = [];
    document.addEventListener("animationstart", event => {
      if (event.target.matches(selector)) samples.push(event.target.getBoundingClientRect().top);
    });
    return samples;
  }, preview);
  if (page.viewport().hasTouch) await page.touchscreen.tap(head.x, head.y);
  else await page.mouse.click(head.x, head.y);
  await page.waitForSelector(preview, { visible: true });
  const top = await page.$eval(preview, async card => {
    await Promise.all(card.getAnimations().map(animation => animation.finished));
    return card.getBoundingClientRect().top;
  });
  assert.ok(await positions.evaluate((samples, top) => samples.some(start => start > top), top),
    "The sample rises into place when the head is tapped");
  await page.keyboard.press("Escape");
  await page.waitForSelector(trigger + ":focus", { visible: true });

  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  await page.keyboard.press("Enter");
  await page.waitForSelector(preview, { visible: true });
  assert.equal(await page.$eval(preview, card => card.getAnimations().length), 0);
  await page.keyboard.press("Escape");
  await page.waitForSelector(trigger + ":focus", { visible: true });
}

async function readFigureLayout(page) {
  return page.evaluate(async () => {
    // Chrome can wait for the paused scripts before resolving fonts.ready
    // when the shell uses only system fonts. Wait for a painted frame here.
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const poster = Array.from(document.querySelectorAll("main div")).find(element =>
      getComputedStyle(element).backgroundImage.includes("/glass-figure/resting-")
    );
    if (!poster) throw new Error("Expected the discovery poster in the workspace");
    const { left, top, width, height } = poster.getBoundingClientRect();
    return { left, top, width, height };
  });
}

async function checkMobileFigureSize(page, initialLayout) {
  const viewport = page.viewport();
  assert.equal(initialLayout.width, initialLayout.height, "Reserve the square before hydration");
  try {
    // At 390px wide, changing the height from 836px to 835px used to switch artwork and 3D zoom.
    for (const height of [836, 835, 750]) {
      await page.setViewport({ ...viewport, height });
      const layout = await readFigureLayout(page);
      assert.equal(layout.width, initialLayout.width);
      assert.equal(layout.height, initialLayout.height);
    }
  } finally {
    await page.setViewport(viewport);
  }
}

function readBookmark(page, selector) {
  return page.$eval(selector, button => ({
    label: button.getAttribute("aria-label"),
    width: button.offsetWidth,
    height: button.offsetHeight,
  }));
}

async function checkRestoredCatalog(page, card) {
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  await page.tap('nav a[href="#friends"]');
  await page.waitForSelector("#public-records-title", { visible: true });

  // Record the first commit. Waiting for the next intersection notification
  // would miss a frame of empty posters when Back restores the scroll position.
  const firstRender = await page.evaluateHandle(selector => {
    const result = {};
    const observer = new MutationObserver(() => {
      const article = document.querySelector(selector)?.closest("article");
      if (!article) return;
      result.hasArtwork = !!article.querySelector("img") && !!article.querySelector("button[aria-pressed] svg");
      observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return result;
  }, card);
  await page.goBack({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(card, { visible: true });
  assert.ok(await firstRender.evaluate(result => result.hasArtwork), "Back immediately restores the poster and bookmark");
}

// The fragment never reaches the server. Hold hydration to verify the real first paint.
export async function checkDiscoveryEntry(page, base) {
  const isMobile = page.viewport().isMobile;
  const posters = [];
  const scripts = Promise.withResolvers();
  let workspaceScripts = Promise.withResolvers();
  let workspaceRequested;
  let stalledPoster;
  let entryScripts;
  const stylesheets = Promise.withResolvers();
  const matchPoster = /\/glass-figure\/resting-(portrait|wide)\.webp$/;
  let directEntry = false;
  let heldStylesheets = 0;
  let filmPageRequests = 0;
  await page.setCacheEnabled(false);
  await page.setRequestInterception(true);
  async function intercept(request) {
    const path = new URL(request.url()).pathname;
    if (directEntry && path === "/films") filmPageRequests += 1;
    const variant = path.match(matchPoster)?.[1];
    if (variant) {
      posters.push(variant);
      stylesheets.resolve();
      if (stalledPoster) await stalledPoster.promise;
    }
    // 모바일에서는 CSS가 도착하기 전에 캐릭터 요청이 시작돼야 한다.
    if (directEntry && isMobile && request.resourceType() === "stylesheet") {
      heldStylesheets += 1;
      await stylesheets.promise;
    }
    if (directEntry && request.resourceType() === "script" && path.startsWith("/_next/")) {
      if (entryScripts && !entryScripts.has(request.url())) {
        workspaceRequested?.resolve(true);
        await workspaceScripts.promise;
      } else {
        await scripts.promise;
      }
    }
    return request.continue();
  }
  page.on("request", intercept);

  try {
    await page.goto(new URL("/app#friends", base).href, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#public-records-title", { visible: true });
    assert.deepEqual(posters, [], "A direct friends visit should not request discovery artwork");
    assert.equal(await page.evaluate(() =>
      performance.getEntriesByType("resource").some(entry => entry.name.includes("/glass-figure/"))
    ), false, "A direct friends visit should not initialize the figure");

    // Changing only the fragment reuses the already hydrated friends document.
    await page.goto("about:blank");
    directEntry = true;
    const [earlyPoster] = await Promise.all([
      page.waitForResponse(response => matchPoster.test(new URL(response.url()).pathname)),
      page.goto(new URL("/app#discover", base).href, { waitUntil: "domcontentloaded" }),
    ]);
    if (isMobile) {
      assert.ok(heldStylesheets > 0, "A real stylesheet was held until the portrait request");
    }
    assert.ok(earlyPoster.ok(), "The poster loads before hydration");
    const expected = isMobile ? "portrait" : "wide";
    assert.deepEqual(posters, [expected]);
    const guestLink = 'p[data-pending] a[href="/"]';
    await page.waitForSelector(guestLink, { visible: true });
    assert.ok(await page.$eval(guestLink, link => link.parentElement.textContent.includes("로그인 없이")));
    const loadingLayout = await readFigureLayout(page);
    assert.equal(await page.evaluate(() =>
      performance.getEntriesByType("resource").some(entry => entry.name.includes("/fonts/workspace/"))
    ), false, "Placeholder text should not compete with the discovery poster for the workspace font");
    // Hold the deferred workspace separately. The initial menu should become
    // interactive without replacing the content that is already on screen.
    const pendingMain = await page.waitForSelector("main[aria-busy]");
    const poster = await page.waitForSelector('main[aria-busy] [elementtiming="discovery-poster"]', { visible: true });
    const firstPaint = await page.evaluateHandle(element => {
      const result = { painted: false };
      const observer = new PerformanceObserver(list => {
        if (!list.getEntries().some(entry => entry.element === element)) return;
        result.painted = true;
        observer.disconnect();
      });
      observer.observe({ type: "element", buffered: true });
      return result;
    }, poster);
    await page.waitForFunction(result => result.painted, {}, firstPaint);
    await firstPaint.dispose();
    assert.ok(await page.$('header button[aria-label="통합 검색 열기"]:disabled'), "Reserve the search button before hydration");
    assert.equal(await page.$('header a[href="/films"]'), null);
    entryScripts = new Set(await page.$$eval("script[src]", nodes => nodes.map(node => node.src)));
    scripts.resolve();
    await page.waitForSelector('nav a[href="#discover"][aria-current="page"]', { visible: true });
    assert.ok(await pendingMain.evaluate(main => main.isConnected), "Hydration preserves the first loading screen");
    workspaceScripts.resolve();
    await page.waitForSelector("main:not([aria-busy]) button[aria-controls][aria-expanded=false]", { visible: true });
    await page.waitForFunction(() => performance.getEntriesByType("resource")
      .some(entry => entry.name.endsWith("/glass-figure/glass-figure.js")));
    assert.equal(filmPageRequests, 0, "The header does not load the films page on entry");
    assert.deepEqual(posters, [expected], "The interactive view reuses the same art");
    await page.evaluate(async () => { await document.fonts.ready; });
    const interactiveLayout = await readFigureLayout(page);
    assert.ok(await page.$eval("main h1", heading =>
      getComputedStyle(heading).fontFamily.includes("Moviemo Workspace") &&
      document.fonts.check('600 16px "Moviemo Workspace"', "무비모") &&
      performance.getEntriesByType("resource").some(entry => entry.name.includes("/fonts/workspace/"))
    ), "The interactive heading uses the loaded workspace font");
    for (const edge of ["left", "top", "width", "height"]) {
      assert.ok(Math.abs(loadingLayout[edge] - interactiveLayout[edge]) <= 1, "Stable figure " + edge);
    }
    if (isMobile) {
      await checkMobileFigureSize(page, loadingLayout);
      assert.deepEqual(posters, ["portrait"], "Changing viewport height never loads the wide artwork");
    }

    const card = 'section[aria-label="영화 목록"] article button';
    await page.waitForSelector(card, { visible: true });
    const bookmark = card + "[aria-pressed]";
    const initialBookmark = await readBookmark(page, bookmark);
    assert.ok(initialBookmark.label, "The bookmark has an accessible name before scroll");
    const initialTop = await page.$eval(card, element => element.getBoundingClientRect().top);
    if (initialTop > page.viewport().height + 320) {
      assert.equal(await page.$(card + " img"), null, "A distant poster waits until the catalog approaches");
      assert.equal(await page.$(bookmark + " svg"), null, "Distant bookmark artwork waits with the poster");
    }
    await page.$eval(card, element => element.scrollIntoView({ block: "center", behavior: "instant" }));
    await page.waitForSelector(card + " img", { visible: true });
    await page.waitForSelector(bookmark + " svg", { visible: true });
    assert.deepEqual(await readBookmark(page, bookmark), initialBookmark, "The visible icon preserves the bookmark label and hit area");
    await page.waitForFunction(selector => {
      const poster = document.querySelector(selector);
      return poster?.complete && poster.naturalWidth > 0;
    }, {}, card + " img");
    if (isMobile) await checkRestoredCatalog(page, card);

    // Start a fresh visit so Chrome cannot restore the catalog scroll over the desktop menu.
    await page.goto("about:blank");
    workspaceScripts = Promise.withResolvers();
    workspaceRequested = Promise.withResolvers();
    await page.goto(new URL("/app#discover", base).href, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('nav a[href="#discover"][aria-current="page"]', { visible: true });
    // The menu may activate before the poster is painted. Click while the actual request is held.
    const inFlight = await Promise.race([
      workspaceRequested.promise,
      delay(page.getDefaultTimeout(), false, { ref: false }),
    ]);
    assert.ok(inFlight, "The discovery workspace is in flight before switching tabs");
    const friends = 'nav a[href="#friends"]';
    if (isMobile) await page.tap(friends);
    else await page.click(friends);
    await page.waitForSelector(friends + '[aria-current="page"]', { visible: true });
    assert.ok(await page.$("main[aria-busy]"), "Navigation works before the workspace finishes loading");
    workspaceScripts.resolve();
    await page.waitForSelector(
      'main:not([aria-busy]) .public-community:not(:has([role="status"], [role="alert"])) #public-records-title',
      { visible: true },
    );
    assert.equal(new URL(page.url()).hash, "#friends", "The loaded workspace keeps the selected tab");

    // Even if the first image never arrives, the bare /app route must still become usable.
    await page.goto("about:blank");
    posters.length = 0;
    stalledPoster = Promise.withResolvers();
    await page.goto(new URL("/app", base).href, { waitUntil: "domcontentloaded" });
    const search = await page.waitForSelector('main:not([aria-busy]) input[aria-label="영화 검색"]', { visible: true });
    assert.deepEqual(posters, [expected]);
    assert.equal(await search.evaluate(input => input.disabled), false, "Search works while the poster is pending");
  } finally {
    stalledPoster?.resolve();
    stylesheets.resolve();
    scripts.resolve();
    workspaceScripts.resolve();
    page.off("request", intercept);
    await page.setRequestInterception(false);
  }
}

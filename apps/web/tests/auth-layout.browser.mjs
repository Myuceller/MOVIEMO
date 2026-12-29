import assert from "node:assert/strict";

const posterSelector = '#main[data-mode="login"] > div[aria-hidden="true"] img';

async function readSettingsLayout(page) {
  return page.evaluate(async (selector) => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const main = document.querySelector("#main").getBoundingClientRect();
    return {
      top: main.top,
      left: main.left,
      height: main.height,
      viewportHeight: innerHeight,
      emailTop: document.querySelector('input[name="email"]')?.getBoundingClientRect().top,
      leadingPoster: document.querySelector(selector)?.src,
    };
  }, posterSelector);
}

// Keep the session check and the slow poster list visible for separate paints.
export async function checkGuestSettingsLayout(page, base) {
  const scripts = Promise.withResolvers();
  const posterList = Promise.withResolvers();
  const posterRequests = [];
  const optimizerRequests = [];
  const posters = Array.from({ length: 20 }, (_, index) => ({
    movieId: 800000 + index,
    title: `영화 ${index}`,
    koreanRating: "12",
    src: `https://image.tmdb.org/t/p/w500/fixture${index}.jpg`,
  }));
  async function intercept(request) {
    const url = new URL(request.url());
    if (request.resourceType() === "script") await scripts.promise;
    if (url.pathname === "/api/movies/login-posters") {
      await posterList.promise;
      return request.respond({ contentType: "application/json", body: JSON.stringify({ posters }) });
    }
    if (url.pathname === "/_next/image") {
      optimizerRequests.push(request.url());
      return request.respond({ status: 402 });
    }
    const isTmdb = url.origin === "https://image.tmdb.org";
    if (isTmdb || url.pathname.startsWith("/images/")) posterRequests.push(request.url());
    if (isTmdb) {
      return request.respond({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="240"></svg>',
      });
    }
    return request.continue();
  }

  await page.setCacheEnabled(false);
  await page.setRequestInterception(true);
  page.on("request", intercept);
  try {
    await page.goto(new URL("/settings", base).href, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('#main [role="status"]', { visible: true });
    const shifts = await page.evaluateHandle(() => {
      const entries = [];
      const observer = new PerformanceObserver(list => entries.push(...list.getEntries()));
      observer.observe({ type: "layout-shift", buffered: true });
      return () => {
        entries.push(...observer.takeRecords());
        observer.disconnect();
        return entries.filter(entry => !entry.hadRecentInput).reduce((sum, entry) => sum + entry.value, 0);
      };
    });
    const loading = await readSettingsLayout(page);
    assert.equal(loading.top, 0);
    assert.equal(loading.left, 0);
    assert.ok(loading.height >= loading.viewportHeight - 1);
    assert.equal(loading.emailTop, undefined);
    const hasSessionKey = await page.$eval('script[data-src-set]', script => !!script.dataset.storageKey);
    if (hasSessionKey) {
      await page.waitForFunction(() => performance.getEntriesByType("resource")
        .some(entry => entry.initiatorType === "link" && new URL(entry.name).pathname === "/images/interstellar.jpg"));
    }
    const earlyRequests = posterRequests.slice();

    scripts.resolve();
    await page.waitForSelector('form input[autocomplete="current-password"]', { visible: true });
    await page.waitForFunction(selector => document.querySelectorAll(selector).length === 20,
      {}, posterSelector);
    const fallback = await readSettingsLayout(page);
    assert.equal(fallback.top, loading.top);
    assert.equal(fallback.left, loading.left);

    posterList.resolve();
    await page.waitForFunction(selector => Array.from(document.querySelectorAll(selector))
      .some(image => image.offsetWidth > 0 && image.complete && image.naturalWidth > 0),
      {}, posterSelector + '[src*="fixture"]');
    const updated = await readSettingsLayout(page);
    assert.deepEqual(optimizerRequests, [], "Poster requests must bypass the image optimizer");
    const shiftSum = await shifts.evaluate(readSum => readSum());
    console.log("AUTH_LAYOUT", JSON.stringify({ loading, fallback, updated, shiftSum }));
    assert.equal(updated.leadingPoster, fallback.leadingPoster);
    const leadingImage = await page.$eval(posterSelector, image => image.currentSrc);
    if (hasSessionKey) assert.deepEqual(earlyRequests, [leadingImage], "Only the first poster loads before hydration");
    assert.equal(posterRequests.filter(url => url === leadingImage).length, 1, "Reuse the leading poster");
    assert.ok(Math.abs(updated.emailTop - fallback.emailTop) <= 1);
    assert.ok(shiftSum <= 0.05);

    await page.click('form button:has(strong)');
    await page.waitForSelector('#main[data-mode="signup"] input[name="nickname"]', { visible: true });
    await page.click('form button:has(strong)');
    await page.waitForSelector(posterSelector, { visible: true });
  } finally {
    scripts.resolve();
    posterList.resolve();
    page.off("request", intercept);
    await page.setRequestInterception(false);
  }
}

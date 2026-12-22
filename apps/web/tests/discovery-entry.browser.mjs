import assert from "node:assert/strict";

async function readPosterTop(page) {
  return page.evaluate(async () => {
    await document.fonts.ready;
    const poster = Array.from(document.querySelectorAll("main div")).find(element =>
      getComputedStyle(element).backgroundImage.includes("/glass-figure/resting-")
    );
    if (!poster) throw new Error("Expected the discovery poster in the workspace");
    return poster.getBoundingClientRect().top;
  });
}

// The fragment never reaches the server. Hold hydration to verify the real first paint.
export async function checkDiscoveryEntry(page, base) {
  const posters = [];
  const scripts = Promise.withResolvers();
  const matchPoster = /\/glass-figure\/resting-(portrait|wide)\.webp$/;
  let directEntry = false;
  await page.setCacheEnabled(false);
  await page.setRequestInterception(true);
  async function intercept(request) {
    const path = new URL(request.url()).pathname;
    const variant = path.match(matchPoster)?.[1];
    if (variant) posters.push(variant);
    if (directEntry && request.resourceType() === "script" && path.startsWith("/_next/")) {
      await scripts.promise;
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
    const earlyPoster = page.waitForResponse(response => matchPoster.test(new URL(response.url()).pathname));
    await page.goto(new URL("/app#discover", base).href, { waitUntil: "domcontentloaded" });
    assert.ok((await earlyPoster).ok(), "The poster loads before hydration");
    const expected = page.viewport().isMobile ? "portrait" : "wide";
    assert.deepEqual(posters, [expected]);
    const guestLink = 'p[data-pending] a[href="/"]';
    await page.waitForSelector(guestLink, { visible: true });
    assert.ok(await page.$eval(guestLink, link => link.parentElement.textContent.includes("로그인 없이")));
    const loadingTop = await readPosterTop(page);
    scripts.resolve();
    await page.waitForSelector("main:not([aria-busy]) button[aria-controls][aria-expanded=false]", { visible: true });
    await page.waitForFunction(() => performance.getEntriesByType("resource")
      .some(entry => entry.name.endsWith("/glass-figure/glass-figure.js")));
    assert.deepEqual(posters, [expected], "The interactive view reuses the same art");
    const interactiveTop = await readPosterTop(page);
    assert.ok(Math.abs(loadingTop - interactiveTop) <= 1, "The stage stays in place when the session resolves");

    const card = 'section[aria-label="영화 목록"] article button';
    await page.waitForSelector(card, { visible: true });
    const initialTop = await page.$eval(card, element => element.getBoundingClientRect().top);
    if (initialTop > page.viewport().height + 320) {
      assert.equal(await page.$(card + " img"), null, "A distant poster waits until the catalog approaches");
    }
    await page.$eval(card, element => element.scrollIntoView({ block: "center", behavior: "instant" }));
    await page.waitForSelector(card + " img", { visible: true });
    await page.waitForFunction(selector => {
      const poster = document.querySelector(selector);
      return poster?.complete && poster.naturalWidth > 0;
    }, {}, card + " img");
  } finally {
    scripts.resolve();
    page.off("request", intercept);
    await page.setRequestInterception(false);
  }
}

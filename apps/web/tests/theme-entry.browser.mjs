import assert from "node:assert/strict";

function readThemeLayout(page) {
  return page.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const heading = document.querySelector("main h1");
    const main = document.querySelector("main");
    return {
      heading: heading.innerText,
      headingTop: heading.getBoundingClientRect().top,
      hasBanner: !main.matches("header + main:last-child"),
      headerBackground: getComputedStyle(document.querySelector("header")).backgroundColor,
      mainOverflow: getComputedStyle(main).overflowX,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
}

// A direct visit must show the same heading even if app scripts arrive late.
export async function checkThemeEntry(page, base) {
  const scripts = Promise.withResolvers();
  const fonts = [];
  const artwork = [];
  async function intercept(request) {
    const path = new URL(request.url()).pathname;
    if (request.resourceType() === "font") fonts.push(path);
    if (path.includes("/glass-figure/")) artwork.push(path);
    if (request.resourceType() === "script" && path.startsWith("/_next/")) await scripts.promise;
    return request.continue();
  }

  await page.setCacheEnabled(false);
  await page.setRequestInterception(true);
  page.on("request", intercept);
  try {
    await page.goto(new URL("/app#themes", base).href, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("main[aria-busy] h1", { visible: true });
    await page.waitForFunction(() => [...document.fonts].some(font =>
      font.family.includes("Moviemo Workspace") && font.status === "loaded"
    ));
    const initial = await readThemeLayout(page);
    assert.equal(initial.hasBanner, false, "No guest banner surrounds the loading prompt");

    scripts.resolve();
    await page.waitForSelector('main header + button[type="button"]', { visible: true });
    await page.evaluate(async () => { await document.fonts.ready; });
    const ready = await readThemeLayout(page);
    assert.equal(ready.heading, initial.heading);
    assert.equal(ready.headerBackground, initial.headerBackground, "Header color stays consistent");
    assert.equal(ready.mainOverflow, initial.mainOverflow, "The initial spotlight has the same edge clipping");
    assert.ok(Math.max(initial.overflow, ready.overflow) <= 1, "The spotlight fits the viewport");
    assert.equal(ready.hasBanner, false, "No guest banner surrounds the first record prompt");
    assert.ok(Math.abs(ready.headingTop - initial.headingTop) <= 1, "The theme heading stays in place");
    assert.deepEqual(artwork, [], "Theme entry should not fetch discovery artwork");
    assert.equal(fonts.length, 1, `Unexpected theme fonts: ${fonts.join(", ")}`);
    assert.ok(fonts[0].startsWith("/fonts/workspace/"));
  } finally {
    scripts.resolve();
    page.off("request", intercept);
    await page.setRequestInterception(false);
  }
}

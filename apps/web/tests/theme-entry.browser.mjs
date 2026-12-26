import assert from "node:assert/strict";

function readThemeLayout(page) {
  return page.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const heading = document.querySelector("main h1");
    const notice = document.querySelector('p:has(> a[href="/"])');
    const main = document.querySelector("main");
    return {
      heading: heading.innerText,
      headingTop: heading.getBoundingClientRect().top,
      noticeTop: notice.getBoundingClientRect().top,
      noticeHeight: notice.offsetHeight,
      mainEnd: main.getBoundingClientRect().bottom,
      headerBackground: getComputedStyle(document.querySelector("header")).backgroundColor,
      mainOverflow: getComputedStyle(main).overflowX,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
}

// A direct visit must show the same heading and guest notice even if app scripts arrive late.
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
    await page.waitForSelector("p[data-pending]", { visible: true });
    await page.waitForFunction(() => [...document.fonts].some(font =>
      font.family.includes("Moviemo Workspace") && font.status === "loaded"
    ));
    const initial = await readThemeLayout(page);
    assert.ok(initial.noticeTop >= initial.mainEnd - 1, "The notice starts below the theme prompt");

    scripts.resolve();
    await page.waitForSelector('main header + button[type="button"]', { visible: true });
    await page.evaluate(async () => { await document.fonts.ready; });
    const ready = await readThemeLayout(page);
    assert.equal(ready.heading, initial.heading);
    assert.equal(ready.headerBackground, initial.headerBackground, "Header color stays consistent");
    assert.equal(ready.mainOverflow, initial.mainOverflow, "The initial spotlight has the same edge clipping");
    assert.ok(Math.max(initial.overflow, ready.overflow) <= 1, "The spotlight fits the viewport");
    for (const key of ["headingTop", "noticeTop", "noticeHeight"]) {
      assert.ok(Math.abs(ready[key] - initial[key]) <= 1, `${key} changed from ${initial[key]} to ${ready[key]}`);
    }
    assert.deepEqual(artwork, [], "Theme entry should not fetch discovery artwork");
    assert.equal(fonts.length, 1, `Unexpected theme fonts: ${fonts.join(", ")}`);
    assert.ok(fonts[0].startsWith("/fonts/workspace/"));
  } finally {
    scripts.resolve();
    page.off("request", intercept);
    await page.setRequestInterception(false);
  }
}

import assert from "node:assert/strict";

async function readHeadingLayout(heading) {
  return heading.evaluate(async (element) => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const root = document.documentElement;
    return {
      top: element.getBoundingClientRect().top,
      overflow: root.scrollWidth - root.clientWidth,
      loading: document.fonts.status === "loading",
      loaded: [...document.fonts].some(font => font.status === "loaded"),
    };
  });
}

export async function checkEntryFonts(page, baseUrl) {
  // Force a fresh request even when two consecutive documents use the same subset.
  await page.setCacheEnabled(false);
  await page.setRequestInterception(true);
  const fontPaths = [];
  let pendingFonts;
  async function holdFonts(request) {
    if (request.resourceType() === "font") {
      fontPaths.push(new URL(request.url()).pathname);
      await pendingFonts.promise;
    }
    return request.continue();
  }
  page.on("request", holdFonts);

  try {
    for (const path of ["/", "/privacy", "/terms", "/support", "/account/delete"]) {
      pendingFonts = Promise.withResolvers();
      fontPaths.length = 0;
      await page.goto(new URL(path, baseUrl).href, { waitUntil: "domcontentloaded" });
      const heading = await page.waitForSelector("main h1", { visible: true });
      await page.waitForSelector('nav a[href="/support"]', { visible: true });
      const before = await readHeadingLayout(heading);
      assert.ok(before.loading, `${path} renders while its font is pending`);

      pendingFonts.resolve();
      await page.evaluate(async () => { await document.fonts.ready; });
      // Include route prefetches, which can start after the page font has settled.
      await page.waitForNetworkIdle();
      const after = await readHeadingLayout(heading);
      const subset = path === "/" ? "landing" : "policy";
      assert.ok(after.loaded, `${path} successfully loads the entry font`);
      assert.equal(fontPaths.length, 1, `${path} requested ${fontPaths.join(", ")}`);
      assert.ok(fontPaths[0].startsWith(`/fonts/${subset}/`), `${path} uses the ${subset} subset`);
      assert.ok(Math.max(before.overflow, after.overflow) <= 1, `${path} fits the viewport`);
      if (subset === "policy") {
        const shift = Math.abs(after.top - before.top);
        assert.ok(shift <= 1, `${path} heading moved by ${shift}px after loading its font`);
      }
    }
  } finally {
    pendingFonts?.resolve();
    page.off("request", holdFonts);
    await page.setRequestInterception(false);
  }
}

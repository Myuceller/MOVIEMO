import assert from "node:assert/strict";

async function readLayout(page, anchor) {
  return page.evaluate(async selector => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const title = document.querySelector("main h1").getBoundingClientRect();
    const control = document.querySelector(selector).getBoundingClientRect();
    return {
      titleX: title.x,
      titleY: title.y,
      controlY: control.y,
      footerVisible: document.querySelector("footer").getBoundingClientRect().top < innerHeight - 1,
    };
  }, anchor);
}

/** Hold lazy scripts after hydration to exercise real tab fallbacks even on a fast connection. */
export async function checkWorkspaceLayout(page, base) {
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  await page.setCacheEnabled(false);
  await page.goto(new URL("/app#diary", base).href, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('main button[aria-current="date"]:enabled');
  await page.setRequestInterception(true);

  let pendingScripts;
  async function holdScript(request) {
    const isChunk = request.resourceType() === "script" && new URL(request.url()).pathname.startsWith("/_next/static/");
    if (isChunk && pendingScripts) await pendingScripts.promise;
    await request.continue();
  }
  page.on("request", holdScript);
  try {
    const tabs = [
      {
        view: "print",
        anchor: 'input[aria-label="프린트 제목"]',
        loading: 'input[aria-label="프린트 제목"]:disabled',
        ready: 'input[aria-label="프린트 제목"]:enabled',
      },
      {
        view: "collection",
        anchor: '[aria-label="컬렉션 보기"]',
        loading: "main section [role=status]",
        ready: 'input[aria-label="영화 기록 검색"]',
      },
    ];
    for (const tab of tabs) {
      pendingScripts = Promise.withResolvers();
      await page.evaluate(view => { location.hash = view; }, tab.view);
      await page.waitForSelector(tab.anchor, { visible: true });
      await page.waitForSelector(tab.loading, { visible: true });
      assert.equal(await page.$(tab.ready), null, "The selected module is still loading");
      assert.equal(await page.$("main h2"), null, "Empty guidance waits for the data");
      const loading = await readLayout(page, tab.anchor);

      pendingScripts.resolve();
      pendingScripts = undefined;
      await page.waitForSelector(tab.ready, { visible: true });
      const ready = await readLayout(page, tab.anchor);
      for (const coordinate of ["titleX", "titleY", "controlY"]) {
        assert.ok(Math.abs(loading[coordinate] - ready[coordinate]) <= 1, tab.view + " " + coordinate + " moved");
      }
      assert.equal(loading.footerVisible || ready.footerVisible, false, "The footer stays below the first screen");
      if (tab.view === "collection") {
        assert.equal(await page.$$eval("main h2", titles => titles.length), 1, "One empty collection prompt");
      }
    }
  } finally {
    pendingScripts?.resolve();
    page.off("request", holdScript);
    await page.setRequestInterception(false);
  }
}

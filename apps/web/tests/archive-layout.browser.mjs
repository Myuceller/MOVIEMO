import assert from "node:assert/strict";

async function readArchiveLayout(page, controlSelector) {
  return page.evaluate(async selector => {
    const main = document.querySelector("main");
    const section = main.querySelector("section");
    const transitions = main.getAnimations({ subtree: true })
      .filter((animation) => animation.effect.getTiming().iterations !== Infinity);
    await Promise.allSettled(transitions.map((animation) => animation.finished));
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    const heading = section.querySelector("h1").getBoundingClientRect();
    const controlTop = section.querySelector(selector).getBoundingClientRect().top;
    const noticeHeight = document.querySelector("[data-guest-notice]")?.getBoundingClientRect().height ?? 0;
    const footerTop = document.querySelector("footer").getBoundingClientRect().top;
    const nestedScroll = [main, ...main.querySelectorAll("*")].some((element) =>
      element.scrollHeight > element.clientHeight + 1 &&
      ["auto", "scroll"].includes(getComputedStyle(element).overflowY)
    );
    const content = section.lastElementChild;
    const contentEnd = content.getBoundingClientRect().bottom +
      parseFloat(getComputedStyle(content).marginBottom) +
      parseFloat(getComputedStyle(section).paddingBottom);
    return {
      controlTop,
      headingTop: heading.top,
      headingLeft: heading.left,
      footerTop,
      viewportHeight: innerHeight,
      footerGap: footerTop - noticeHeight - Math.max(innerHeight, contentEnd),
      nestedScroll,
    };
  }, controlSelector);
}

export async function checkArchiveLayout(page, base) {
  // Start with a hydrated workspace. Hold only scripts requested by the next tab.
  await page.setCacheEnabled(false);
  await page.goto(new URL("/app#diary", base).href, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('main button[aria-current="date"]:enabled', { visible: true });
  await page.setRequestInterception(true);
  let pendingModule;
  let heldScripts = 0;
  async function holdModule(request) {
    if (pendingModule && request.resourceType() === "script" &&
      new URL(request.url()).pathname.startsWith("/_next/static/chunks/")) {
      heldScripts += 1;
      await pendingModule.promise;
    }
    return request.continue();
  }
  page.on("request", holdModule);

  try {
    for (const [tab, readyInput, controlSelector] of [
      ["print", 'main input[aria-label="프린트 제목"]:enabled', 'input[aria-label="프린트 제목"]'],
      ["collection", 'main input[aria-label="영화 기록 검색"]', '[aria-label="컬렉션 보기"]'],
    ]) {
      heldScripts = 0;
      pendingModule = Promise.withResolvers();
      await page.evaluate((tab) => { window.location.hash = tab; }, tab);
      await page.waitForSelector('main:not([aria-busy=true]) section div[role=status]', { visible: true });
      assert.equal(await page.$(readyInput), null);
      assert.equal(await page.$("main section h2"), null, "Empty guidance waits for the module");
      const loading = await readArchiveLayout(page, controlSelector);
      assert.ok(heldScripts > 0, "A real module request was held during the loading check");

      pendingModule.resolve();
      pendingModule = null;
      await page.waitForSelector(readyInput, { visible: true });
      await page.waitForSelector("main section h2", { visible: true });
      const ready = await readArchiveLayout(page, controlSelector);
      console.log("ARCHIVE_LAYOUT", tab, JSON.stringify({ heldScripts, loading, ready }));
      if (tab === "collection") {
        assert.equal(await page.$$eval("main section h2", headings => headings.length), 1, "One empty collection prompt");
      }
      assert.ok(Math.abs(loading.controlTop - ready.controlTop) <= 1, "The first control stays at the same height");
      assert.ok(Math.abs(loading.headingTop - ready.headingTop) <= 1, "Heading stays at the same height");
      assert.ok(Math.abs(loading.headingLeft - ready.headingLeft) <= 1, "Heading stays aligned");
      for (const layout of [loading, ready]) {
        assert.ok(layout.footerTop >= layout.viewportHeight - 1, "No visible footer jumps on load");
        assert.ok(Math.abs(layout.footerGap) <= 1, "Only the designed spacing precedes the footer");
        assert.equal(layout.nestedScroll, false, "Archive content uses the document scrollbar");
      }
    }
  } finally {
    pendingModule?.resolve();
    page.off("request", holdModule);
    await page.setRequestInterception(false);
  }
}

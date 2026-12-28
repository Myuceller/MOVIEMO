import assert from "node:assert/strict";

function isNextChunkScript(request) {
  if (request.resourceType() !== "script") return false;
  const { pathname } = new URL(request.url());
  // Vercel enables Next.js immutable assets, while local builds use the default path.
  return pathname.startsWith("/_next/static/chunks/") || pathname.startsWith("/_next/static/immutable/chunks/");
}

// 본문 코드가 도착하기 전에는 컬렉션의 메뉴와 비회원 안내만 표시한다.
export async function checkCollectionEntry(page, base) {
  const scripts = Promise.withResolvers();
  const workspaceFonts = [];
  async function intercept(request) {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/fonts/workspace/")) workspaceFonts.push(path);
    if (isNextChunkScript(request)) await scripts.promise;
    return request.continue();
  }

  await page.setCacheEnabled(false);
  await page.setRequestInterception(true);
  page.on("request", intercept);
  try {
    await page.goto(new URL("/app#collection", base).href, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("p[data-pending]", { visible: true });
    const initialTop = await page.$eval("main[aria-busy]", async main => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return main.getBoundingClientRect().top;
    });
    assert.deepEqual(workspaceFonts, [], "The initial collection notice waits to load workspace fonts");

    scripts.resolve();
    const search = await page.waitForSelector('main:not([aria-busy]) input[aria-label="영화 기록 검색"]', { visible: true });
    const readyTop = await page.$eval("main", async main => {
      await document.fonts.ready;
      return main.getBoundingClientRect().top;
    });
    assert.ok(workspaceFonts.length > 0, "Collection content still loads the brand font");
    assert.ok(Math.abs(readyTop - initialTop) <= 1, "The collection stays in place after the font loads");
    await search.type("movie");
    await page.locator('label:has(input[aria-label="영화 기록 검색"]) button').click();
    assert.equal(await search.evaluate(input => input.value), "", "The first collection search can be cleared");
  } finally {
    scripts.resolve();
    page.off("request", intercept);
    await page.setRequestInterception(false);
  }
}

async function readArchiveLayout(page) {
  return page.evaluate(async () => {
    const main = document.querySelector("main");
    const section = main.querySelector("section");
    const transitions = main.getAnimations({ subtree: true })
      .filter((animation) => animation.effect.getTiming().iterations !== Infinity);
    await Promise.allSettled(transitions.map((animation) => animation.finished));
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    const heading = section.querySelector("h1").getBoundingClientRect();
    const collectionTabs = section.querySelector('[aria-label="컬렉션 보기"]');
    const controls = collectionTabs
      ? [
          collectionTabs,
          ...collectionTabs.querySelectorAll("button"),
          [...section.querySelectorAll("button")].find(button => button.textContent.includes("다시 본 영화")),
        ]
      : [...section.querySelectorAll('aside input, aside [role="group"], aside select')];
    const controlRects = controls.map(element => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x, y, width, height };
    });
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
      headingTop: heading.top,
      headingLeft: heading.left,
      controlRects,
      footerTop,
      viewportHeight: innerHeight,
      footerGap: footerTop - contentEnd,
      nestedScroll,
    };
  });
}

export async function checkSegmentHighlight(page, label) {
  const layout = await page.$eval(`[role="group"][aria-label="${label}"]`, async group => {
    const highlight = group.querySelector(':scope > span[aria-hidden="true"]');
    await Promise.all(highlight.getAnimations().map(animation => animation.finished));
    const selected = group.querySelector('button[aria-pressed="true"]');
    const button = selected.getBoundingClientRect();
    const pill = highlight.getBoundingClientRect();
    return {
      label: selected.textContent,
      leftGap: Math.abs(button.left - pill.left),
      rightGap: Math.abs(button.right - pill.right),
      overflow: [...group.querySelectorAll("button")].some(tab => tab.scrollWidth > tab.clientWidth + 1),
    };
  });
  assert.ok(layout.leftGap <= 1 && layout.rightGap <= 1, `Selection must fit the ${layout.label} button`);
  assert.equal(layout.overflow, false, `Each ${label} label fits inside its own tab`);
}

export async function checkArchiveLayout(page, base) {
  // Start with a hydrated workspace. Hold only scripts requested by the next tab.
  await page.setCacheEnabled(false);
  await page.goto(new URL("/app#diary", base).href, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('main button[aria-current="date"]', { visible: true });
  await page.setRequestInterception(true);
  let pendingModule;
  let heldScripts = 0;
  async function holdModule(request) {
    if (pendingModule && isNextChunkScript(request)) {
      heldScripts += 1;
      await pendingModule.promise;
    }
    return request.continue();
  }
  page.on("request", holdModule);

  try {
    for (const [tab, readyInput] of [
      ["print", 'main input[aria-label="프린트 제목"]'],
      ["collection", 'main input[aria-label="영화 기록 검색"]'],
    ]) {
      heldScripts = 0;
      pendingModule = Promise.withResolvers();
      await page.evaluate((tab) => { window.location.hash = tab; }, tab);
      await page.waitForSelector('main:not([aria-busy=true]) section div[role=status]', { visible: true });
      assert.equal(await page.$(readyInput), null);
      assert.equal(await page.$("main section h2"), null, "Empty guidance waits for the module");
      const loading = await readArchiveLayout(page);
      if (tab === "collection") await checkSegmentHighlight(page, "컬렉션 보기");
      assert.ok(heldScripts > 0, "A real module request was held during the loading check");

      pendingModule.resolve();
      pendingModule = null;
      await page.waitForSelector(readyInput, { visible: true });
      await page.waitForSelector("main section h2", { visible: true });
      const ready = await readArchiveLayout(page);
      if (tab === "print") {
        const themeLabel = await page.$eval('main option[value="visual"]', option => option.label);
        assert.ok(themeLabel.trim(), "The print editor includes its theme options");
        const fetchedCoreFont = await page.evaluate(() =>
          performance.getEntriesByType("resource").some(entry => entry.name.includes("/fonts/ui/core-"))
        );
        assert.equal(fetchedCoreFont, false, "The default print options fit the workspace font");
      }
      console.log("ARCHIVE_LAYOUT", tab, JSON.stringify({ heldScripts, loading, ready }));
      assert.ok(Math.abs(loading.headingTop - ready.headingTop) <= 1, "Heading stays at the same height");
      assert.ok(Math.abs(loading.headingLeft - ready.headingLeft) <= 1, "Heading stays aligned");
      assert.equal(loading.controlRects.length, tab === "print" ? 4 : 5);
      assert.equal(ready.controlRects.length, loading.controlRects.length);
      for (const [index, rect] of loading.controlRects.entries()) {
        for (const key of ["x", "y", "width", "height"]) {
          const actual = ready.controlRects[index][key];
          assert.ok(Math.abs(rect[key] - actual) <= 1, `${tab} control ${index} ${key} changed from ${rect[key]} to ${actual}`);
        }
      }
      for (const layout of [loading, ready]) {
        assert.ok(layout.footerTop >= layout.viewportHeight - 1, "No visible footer jumps on load");
        assert.ok(Math.abs(layout.footerGap) <= 1, "Only the designed spacing precedes the footer");
        assert.equal(layout.nestedScroll, false, "Archive content uses the document scrollbar");
      }
      if (tab === "collection") {
        await checkSegmentHighlight(page, "컬렉션 보기");
        const tabs = await page.$$('[aria-label="컬렉션 보기"] button');
        for (const button of tabs.slice(1)) {
          await button.click();
          await page.waitForFunction(tab => tab.getAttribute("aria-pressed") === "true", {}, button);
          await checkSegmentHighlight(page, "컬렉션 보기");
        }
      }
    }
  } finally {
    pendingModule?.resolve();
    page.off("request", holdModule);
    await page.setRequestInterception(false);
  }
}

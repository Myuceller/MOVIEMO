import assert from "node:assert/strict";

function publicFeed(recordCount) {
  const records = Array.from({ length: recordCount }, (_, index) => ({
    id: String(index),
    userId: "test-viewer",
    displayName: "영화 친구",
    createdAt: "2026-12-01T00:00:00Z",
    movie: { id: "157336", title: "인터스텔라", year: 2014, poster: "/images/interstellar.jpg" },
    rating: 4,
    review: "다시 보고 싶은 영화",
  }));
  return { profiles: [], records, page: 1, hasNext: false, nextCursor: null };
}

async function readFeedLayout(page) {
  return page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return {
      headingTop: document.querySelector("#public-records-title").getBoundingClientRect().top,
      feedHeight: document.querySelector(".public-community").getBoundingClientRect().height,
      footerTop: document.querySelector("footer").getBoundingClientRect().top,
      viewportHeight: innerHeight,
    };
  });
}

async function turnFeedPage(page, direction) {
  const button = `nav[aria-label="공개 기록 페이지"] button[aria-label="${direction} 페이지"]`;
  await page.$eval(button, element => element.scrollIntoView({ block: "center", behavior: "instant" }));
  assert.ok(await page.evaluate(() => scrollY > 0), "Start at the end of a long feed");
  if (page.viewport().hasTouch) await page.tap(button);
  else await page.click(button);
  await page.waitForSelector('.public-community [role="status"]', { visible: true });
  const position = await page.$eval(".public-community", feed => ({
    top: feed.getBoundingClientRect().top,
    focused: feed === document.activeElement,
  }));
  assert.ok(Math.abs(position.top) <= 1, "Pagination starts at the heading while loading");
  assert.ok(position.focused, "Keyboard focus follows the new page");
}

// Run in a fresh guest page. Release each response only after Chrome has painted the loading state.
export async function checkGuestFriendsLayout(page, base) {
  let response;
  async function interceptFeed(request) {
    if (new URL(request.url()).pathname !== "/api/public/social") return request.continue();
    const { status, body } = await response.promise;
    return request.respond({ status, contentType: "application/json", body: JSON.stringify(body) });
  }
  await page.setRequestInterception(true);
  page.on("request", interceptFeed);

  try {
    for (const count of [0, 1, 6, 12]) {
      response = Promise.withResolvers();
      if (count === 0) {
        await page.goto(new URL("/app#friends", base).href, { waitUntil: "domcontentloaded" });
      } else {
        await page.reload({ waitUntil: "domcontentloaded" });
      }
      const pendingRecords = '.public-community [role="status"][aria-busy="true"][aria-label="공개 기록을 불러오는 중"]';
      await page.waitForSelector(pendingRecords, { visible: true });
      const loading = await readFeedLayout(page);

      if (count === 0) {
        response.resolve({ status: 503, body: { error: { message: "공개 기록을 불러오지 못했습니다." } } });
        const retry = '.public-community [role="alert"] button';
        await page.waitForSelector(retry, { visible: true });
        const failed = await readFeedLayout(page);
        assert.ok(Math.abs(loading.footerTop - failed.footerTop) <= 1, "The error keeps the footer in place");
        response = Promise.withResolvers();
        await page.click(retry);
        await page.waitForSelector(pendingRecords, { visible: true });
      }

      const feed = publicFeed(count);
      if (count === 12) {
        feed.hasNext = true;
        feed.nextCursor = "next";
      }
      response.resolve({ status: 200, body: feed });
      await page.waitForSelector('.public-community:not(:has([role="status"], [role="alert"]))');
      const loaded = await readFeedLayout(page);
      const records = await page.$$(".public-community article");
      assert.equal(records.length, count);
      assert.ok(Math.abs(loading.headingTop - loaded.headingTop) <= 1, "The heading stays in place");
      if (count === 0) {
        await page.waitForSelector(".public-community > p", { visible: true });
        const additionalFonts = await page.evaluate(() => performance.getEntriesByType("resource")
          .map(entry => new URL(entry.name).pathname)
          .filter(path => path.startsWith("/fonts/ui/core-") || path.startsWith("/fonts/workspace/workspace-extra-")));
        assert.deepEqual(additionalFonts, [], "The guest feed and policy links fit the entry font");
        assert.ok(Math.abs(loading.feedHeight - loaded.feedHeight) <= 1, "Empty feed replaces loading in place");
        assert.ok(Math.abs(loading.footerTop - loaded.footerTop) <= 1, "The empty feed keeps the footer in place");
      } else {
        assert.ok(loading.footerTop >= loading.viewportHeight - 1, "Records do not push a visible footer away");
      }
    }

    response = Promise.withResolvers();
    await turnFeedPage(page, "다음");
    response.resolve({ status: 503, body: { error: { message: "페이지 요청 실패" } } });
    const retry = await page.waitForSelector('.public-community [role="alert"] button', { visible: true });
    assert.ok(await retry.isIntersectingViewport({ threshold: 1 }), "The retry button is on screen");

    response = Promise.withResolvers();
    await retry.click();
    await page.waitForSelector('.public-community [role="status"]', { visible: true });
    const readerY = await page.evaluate(() => {
      window.scrollBy({ top: 120, behavior: "instant" });
      return window.scrollY;
    });
    response.resolve({ status: 200, body: { ...publicFeed(12), page: 2 } });
    await page.waitForSelector(".public-community article");
    assert.equal(await page.evaluate(() => scrollY), readerY, "The response respects scrolling during loading");

    response = Promise.withResolvers();
    await turnFeedPage(page, "이전");
    response.resolve({ status: 200, body: publicFeed(12) });
    await page.waitForSelector(".public-community article");
    assert.ok(await page.$eval(".public-community", feed => Math.abs(feed.getBoundingClientRect().top) <= 1));
  } finally {
    response?.resolve({ status: 200, body: publicFeed(0) });
    page.off("request", interceptFeed);
    await page.setRequestInterception(false);
  }
}

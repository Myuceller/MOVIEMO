import assert from "node:assert/strict";

function profileRecords(recordCount) {
  const records = Array.from({ length: recordCount }, (_, index) => ({
    id: String(index),
    userId: "fixture-friend",
    displayName: "영화 친구",
    createdAt: "2026-12-01T00:00:00Z",
    movie: { id: "157336", title: "인터스텔라", year: 2014, poster: "/images/interstellar.jpg" },
    rating: 4,
    review: "다시 보고 싶은 영화",
  }));
  return { profiles: [{ id: "fixture-friend", displayName: "영화 친구" }], records, page: 1, hasNext: false, nextCursor: null };
}

async function readFeedLayout(page) {
  return page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return {
      headingTop: document.querySelector("#public-records-title").getBoundingClientRect().top,
      feedHeight: document.querySelector(".public-profile-records").getBoundingClientRect().height,
      footerTop: document.querySelector("footer").getBoundingClientRect().top,
      firstRecordTop: document.querySelector(".public-profile-records article")?.getBoundingClientRect().top,
    };
  });
}

async function turnFeedPage(page, direction) {
  const button = `nav[aria-label="공개 기록 페이지"] button[aria-label="${direction} 페이지"]`;
  await page.$eval(button, element => element.scrollIntoView({ block: "center", behavior: "instant" }));
  assert.ok(await page.evaluate(() => scrollY > 0), "Start at the end of a long feed");
  if (page.viewport().hasTouch) await page.tap(button);
  else await page.click(button);
  await page.waitForSelector('.public-profile-records [role="status"]', { visible: true });
  const position = await page.$eval(".public-profile-records", feed => ({
    top: feed.getBoundingClientRect().top,
    focused: feed === document.activeElement,
  }));
  assert.ok(Math.abs(position.top) <= 1, "Pagination starts at the heading while loading");
  assert.ok(position.focused, "Keyboard focus follows the new page");
}

// 회원 세션을 확인한 뒤 개인 프로필을 읽을 때만 모의 응답을 지연한다.
export async function checkProfileRecordsLayout(page, profileUrl, intercept) {
  let response;
  async function interceptProfile(request) {
    const url = new URL(request.url());
    if (url.pathname !== "/api/public/social") return intercept(request);
    assert.equal(url.searchParams.get("profile"), "fixture-friend");
    const { status, body } = await response.promise;
    return request.respond({ status, contentType: "application/json", body: JSON.stringify(body) });
  }
  page.on("request", interceptProfile);

  try {
    for (const count of [0, 1, 6, 12]) {
      response = Promise.withResolvers();
      if (count === 0) {
        await page.goto(profileUrl, { waitUntil: "domcontentloaded" });
      } else {
        await page.reload({ waitUntil: "domcontentloaded" });
      }
      const pendingRecords = '.public-profile-records [role="status"][aria-busy="true"][aria-label="공개 기록을 불러오는 중"]';
      await page.waitForSelector(pendingRecords, { visible: true });
      const loading = await readFeedLayout(page);

      if (count === 0) {
        response.resolve({ status: 503, body: { error: { message: "공개 기록을 불러오지 못했습니다." } } });
        const retry = '.public-profile-records [role="alert"] button';
        const retryButton = await page.waitForSelector(retry, { visible: true });
        const failed = await readFeedLayout(page);
        // 프로필을 읽지 못하면 신고 버튼 자리도 사라진다. 제목과 재시도 버튼을 기준으로 확인한다.
        assert.ok(Math.abs(loading.headingTop - failed.headingTop) <= 1, "Keep the profile heading in place");
        assert.ok(await retryButton.isIntersectingViewport({ threshold: 1 }));
        response = Promise.withResolvers();
        await page.click(retry);
        await page.waitForSelector(pendingRecords, { visible: true });
      }

      const feed = profileRecords(count);
      if (count === 12) {
        feed.hasNext = true;
        feed.nextCursor = "next";
      }
      response.resolve({ status: 200, body: feed });
      await page.waitForSelector('.public-profile-records:not(:has([role="status"], [role="alert"]))');
      const loaded = await readFeedLayout(page);
      const records = await page.$$(".public-profile-records article");
      assert.equal(records.length, count);
      assert.ok(Math.abs(loading.headingTop - loaded.headingTop) <= 1, "The heading stays in place");
      if (count === 0) {
        await page.waitForSelector(".public-profile-records > p", { visible: true });
        assert.ok(Math.abs(loading.feedHeight - loaded.feedHeight) <= 1, "Empty feed replaces loading in place");
        assert.ok(Math.abs(loading.footerTop - loaded.footerTop) <= 1, "The empty feed keeps the footer in place");
      } else {
        assert.ok(Math.abs(loading.firstRecordTop - loaded.firstRecordTop) <= 1, "Keep the first profile record in place");
      }
    }

    response = Promise.withResolvers();
    await turnFeedPage(page, "다음");
    response.resolve({ status: 503, body: { error: { message: "페이지 요청 실패" } } });
    const retry = await page.waitForSelector('.public-profile-records [role="alert"] button', { visible: true });
    assert.ok(await retry.isIntersectingViewport({ threshold: 1 }), "The retry button is on screen");

    response = Promise.withResolvers();
    await retry.click();
    await page.waitForSelector('.public-profile-records [role="status"]', { visible: true });
    const readerY = await page.evaluate(() => {
      window.scrollBy({ top: 120, behavior: "instant" });
      return window.scrollY;
    });
    response.resolve({ status: 200, body: { ...profileRecords(12), page: 2 } });
    await page.waitForSelector(".public-profile-records article");
    assert.equal(await page.evaluate(() => scrollY), readerY, "The response respects scrolling during loading");

    response = Promise.withResolvers();
    await turnFeedPage(page, "이전");
    response.resolve({ status: 200, body: profileRecords(12) });
    await page.waitForSelector(".public-profile-records article");
    assert.ok(await page.$eval(".public-profile-records", feed => Math.abs(feed.getBoundingClientRect().top) <= 1));
  } finally {
    response?.resolve({ status: 200, body: profileRecords(0) });
    page.off("request", interceptProfile);
    await page.setRequestInterception(false);
  }
}

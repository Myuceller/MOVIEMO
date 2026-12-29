import assert from "node:assert/strict";

const recordLink = 'main a[href*="action=record"]';
const providers = 'main section[aria-label="OTT 시청처"]';
const refreshButton = providers + ' button[aria-label="시청처 다시 확인"]';

function createOffers() {
  const service = { id: 1, serviceId: 1, name: "검사 OTT", logoUrl: null };
  return {
    checkedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    sourceUrl: null,
    justWatchUrl: null,
    subscriptions: [service],
    rentals: [{ ...service, priceKrw: 1500 }],
    purchases: [{ ...service, priceKrw: 4500 }],
    free: [],
    withAds: [],
  };
}

async function recordPosition(page) {
  return page.$eval(recordLink, (link) => link.getBoundingClientRect().top + window.scrollY);
}

export async function checkMovieProvidersLayout(page, base) {
  const movieUrl = new URL("/movies/157336", base);
  const providersUrl = new URL("/api/movies/157336/watch-providers", base);
  providersUrl.searchParams.set("region", "KR");
  const isProvidersRequest = (request) => request.url() === providersUrl.href;
  function holdProvidersRequest(request) {
    if (!isProvidersRequest(request)) {
      return request.continue();
    }
  }

  await page.setRequestInterception(true);
  page.on("request", holdProvidersRequest);
  try {
    const [initialRequest] = await Promise.all([
      page.waitForRequest(isProvidersRequest),
      page.goto(movieUrl.href, { waitUntil: "domcontentloaded" }),
    ]);
    await page.waitForSelector(refreshButton + ":disabled");
    await page.waitForSelector(recordLink, { visible: true });
    const poster = await page.$eval("main article > img", image => ({
      loading: image.loading,
      fetchPriority: image.fetchPriority,
    }));
    assert.deepEqual(poster, { loading: "eager", fetchPriority: "high" });
    await page.evaluate(() => document.fonts.ready);
    const loadingTop = await recordPosition(page);

    const offers = createOffers();
    await initialRequest.respond({ contentType: "application/json", body: JSON.stringify(offers) });
    await page.waitForSelector(providers + " dl", { visible: true });
    assert.equal(await page.$$eval(providers + " dt", (rows) => rows.length), 3);
    const prices = await page.$$eval(providers + " dd", rows =>
      rows.map(row => row.innerText.match(/[\d,]+원/)?.[0] ?? ""),
    );
    assert.deepEqual(prices, ["", "1,500원", "4,500원"]);
    const populatedTop = await recordPosition(page);

    const [refreshRequest] = await Promise.all([
      page.waitForRequest(isProvidersRequest),
      page.click(refreshButton),
    ]);
    await page.waitForSelector(refreshButton + ":disabled");
    const refreshTop = await recordPosition(page);
    const empty = { ...offers, subscriptions: [], rentals: [], purchases: [] };
    await refreshRequest.respond({ contentType: "application/json", body: JSON.stringify(empty) });
    await page.waitForSelector(refreshButton + ":enabled");
    assert.equal(await page.$(providers + " dl"), null);
    await page.waitForSelector(providers + " p:not([role=status])", { visible: true });
    const emptyTop = await recordPosition(page);

    const positions = { loadingTop, populatedTop, refreshTop, emptyTop };
    console.log("MOVIE_PROVIDERS", JSON.stringify(positions));
    for (const top of Object.values(positions)) {
      assert.ok(Math.abs(top - loadingTop) <= 1, "The record action stays in place as offers change");
    }
  } finally {
    page.off("request", holdProvidersRequest);
    await page.setRequestInterception(false);
  }
}

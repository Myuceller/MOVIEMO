import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import {
  fetchKoreanWatchAvailability,
  getKoreanMovieWatchAvailability,
  getKoreanWatchAvailability,
  getWatchlistAvailability,
  listKoreanWatchServices,
} from "../src/server/movies/watch-providers";
import { matchesWatchSubscriptions, readSubscribedWatchServices } from "../src/lib/watch-providers";
import { GET as getMovieProviders } from "../src/app/api/movies/[id]/watch-providers/route";
import { GET as getWatchlistProviders } from "../src/app/api/watch-providers/route";
import { GET as getServices } from "../src/app/api/watch-providers/services/route";
import {
  WATCH_PROVIDER_FRESHNESS_MS,
  type MovieWatchAvailability,
  type WatchlistAvailabilityResponse,
} from "../src/types/watch-providers";

const originalToken = process.env.TMDB_READ_ACCESS_TOKEN;
const originalPartnerToken = process.env.JUSTWATCH_PARTNER_TOKEN;
const originalWatchmodeKey = process.env.WATCHMODE_API_KEY;
const checkedAt = Date.parse("2026-12-08T12:00:00Z");
const netflix = { provider_id: 8, provider_name: "Netflix", logo_path: "/netflix.jpg" };
const netflixWithAds = { ...netflix, provider_id: 1796, provider_name: "Netflix Standard with Ads" };
const wavve = { provider_id: 356, provider_name: "wavve", logo_path: "/wavve.jpg" };
const tving = { provider_id: 1883, provider_name: "TVING", logo_path: "/tving.jpg" };
const link = "https://www.themoviedb.org/movie/157336-interstellar/watch?locale=KR";

afterEach(() => {
  mock.restoreAll();
  if (originalWatchmodeKey === undefined) {
    delete process.env.WATCHMODE_API_KEY;
  } else {
    process.env.WATCHMODE_API_KEY = originalWatchmodeKey;
  }
  if (originalPartnerToken === undefined) {
    delete process.env.JUSTWATCH_PARTNER_TOKEN;
  } else {
    process.env.JUSTWATCH_PARTNER_TOKEN = originalPartnerToken;
  }
  if (originalToken === undefined) {
    delete process.env.TMDB_READ_ACCESS_TOKEN;
  } else {
    process.env.TMDB_READ_ACCESS_TOKEN = originalToken;
  }
});

function getRequestUrl(input?: Parameters<typeof fetch>[0]) {
  assert.ok(input);
  return new URL(input instanceof Request ? input.url : input);
}

function mockTmdb(payload: unknown) {
  process.env.TMDB_READ_ACCESS_TOKEN = "test-tmdb-token";
  return mock.method(globalThis, "fetch", async () => Response.json(payload));
}

test("한국 구독·대여·구매·무료·광고형을 분리하고 해외 제공처와 외부 리디렉션을 제외", async () => {
  const fetchMock = mockTmdb({ results: {
    KR: { link, flatrate: [netflixWithAds], rent: [wavve], buy: [tving], free: [wavve], ads: [tving] },
    US: { flatrate: [netflix] },
  } });
  const snapshot = await fetchKoreanWatchAvailability(157336, () => checkedAt);
  assert.deepEqual(snapshot.subscriptions.map((provider) => [provider.id, provider.serviceId]), [
    [1796, 8],
  ]);
  assert.deepEqual(snapshot.rentals.map((provider) => provider.id), [356]);
  assert.deepEqual(snapshot.purchases.map((provider) => provider.id), [1883]);
  assert.deepEqual(snapshot.free.map((provider) => provider.id), [356]);
  assert.deepEqual(snapshot.withAds.map((provider) => provider.id), [1883]);
  assert.equal(snapshot.sourceUrl, link);
  const [url, options] = fetchMock.mock.calls[0].arguments;
  assert.equal(getRequestUrl(url).pathname, "/3/movie/157336/watch/providers");
  assert.equal(options?.cache, "no-store");

  mock.restoreAll();
  mockTmdb({ results: { KR: { link: "https://example.test/movie/157336/watch?locale=KR" } } });
  assert.equal((await fetchKoreanWatchAvailability(157336)).sourceUrl, null);
});

test("OTT 편성이 바뀌면 기존 확인분은 4시간 만료되고 새 응답의 구독 영화만 남음", async () => {
  mockTmdb({ results: { KR: { flatrate: [netflix] } } });
  const previous = await fetchKoreanWatchAvailability(157336, () => checkedAt);
  const subscriptions = new Set([8]);
  const expiry = checkedAt + WATCH_PROVIDER_FRESHNESS_MS;
  assert.equal(matchesWatchSubscriptions(previous, subscriptions, expiry - 1), true);
  assert.equal(matchesWatchSubscriptions(previous, subscriptions, expiry), false);

  mock.restoreAll();
  mockTmdb({ results: { KR: { flatrate: [wavve], rent: [netflix] } } });
  const current = await fetchKoreanWatchAvailability(157336, () => expiry);
  assert.equal(matchesWatchSubscriptions(current, subscriptions, expiry), false);
  assert.equal(matchesWatchSubscriptions(current, new Set([356]), expiry), true);
});

test("빈 한국 데이터와 실패한 영화가 배치에서 구분되고 다른 영화는 표시 가능", async () => {
  mockTmdb({ results: { US: { flatrate: [netflix] } } });
  const empty = await fetchKoreanWatchAvailability(157336, () => checkedAt);
  const availability = await getWatchlistAvailability([1, 2, 3], async (id) => {
    if (id === 2) {
      throw new Error("upstream unavailable");
    }
    return empty;
  });
  assert.deepEqual(empty.subscriptions, []);
  assert.deepEqual(empty.rentals, []);
  assert.equal(availability.movies["1"], empty);
  assert.equal(availability.movies["2"], null);
  assert.equal(availability.movies["3"], empty);
});

test("구독 설정은 한국 OTT 목록을 쓰고 넷플릭스 광고형은 넷플릭스 한 개로 표시", async () => {
  const fetchMock = mockTmdb({ results: [netflixWithAds, tving, netflix, wavve] });
  const services = await listKoreanWatchServices();
  assert.deepEqual(services.map((service) => service.id), [8, 1883, 356]);
  assert.equal(services[0].name, "넷플릭스");
  assert.equal(getRequestUrl(fetchMock.mock.calls[0].arguments[0]).searchParams.get("watch_region"), "KR");
  assert.deepEqual(readSubscribedWatchServices([8, "356", 8, 356, -1, null]), [8, 356]);
});

test("배치 API는 빈 목록, 잘못된 영화 ID, 한도 초과 요청을 외부 조회 전에 거절", async () => {
  const fetchMock = mockTmdb({ results: {} });
  const invalidQueries = [
    "",
    "?ids=",
    "?ids=x",
    "?ids=1&ids=2",
    "?ids=" + Array.from({ length: 13 }, (_, index) => String(index + 1)).join(","),
  ];
  for (const query of invalidQueries) {
    const response = await getWatchlistProviders(new Request("http://localhost/api/watch-providers" + query));
    assert.equal(response.status, 400);
  }
  assert.equal(fetchMock.mock.calls.length, 0);
});

test("동시에 같은 영화를 확인할 때만 요청을 합치고 다음 실패 시 이전 시청처를 돌려주지 않음", async () => {
  const firstLookup = mockTmdb({ results: { KR: { flatrate: [netflix] } } });
  const [detail, watchlist] = await Promise.all([
    getKoreanWatchAvailability(157336),
    getWatchlistAvailability([157336]),
  ]);
  assert.equal(firstLookup.mock.calls.length, 1);
  assert.deepEqual(watchlist.movies["157336"], detail);

  mock.restoreAll();
  mock.method(globalThis, "fetch", async () => Response.json({}, { status: 502 }));
  const failed = await getWatchlistAvailability([157336]);
  assert.equal(failed.movies["157336"], null);
});

test("듄 파트 2는 웨이브 대여에 확인된 티빙 구매와 Apple 원화 가격을 합침", async () => {
  process.env.TMDB_READ_ACCESS_TOKEN = "test-tmdb-token";
  delete process.env.JUSTWATCH_PARTNER_TOKEN;
  mock.method(globalThis, "fetch", async (input: URL | string) => {
    const url = new URL(input);
    if (url.hostname === "www.tving.com") {
      return new Response('<span class="tag">구매</span><script>{"cms_item_id":"M000380400"}</script>');
    }
    if (url.hostname === "itunes.apple.com") {
      assert.equal(url.searchParams.get("id"), "1725365997");
      assert.equal(url.searchParams.get("country"), "kr");
      return Response.json({ results: [{
        kind: "feature-movie",
        trackId: 1725365997,
        country: "KOR",
        currency: "KRW",
        trackPrice: 5000,
      }] });
    }
    return Response.json({ results: { KR: { rent: [wavve], link } } });
  });

  const detail = await getKoreanMovieWatchAvailability(693134);
  assert.deepEqual(detail.subscriptions, []);
  assert.deepEqual(detail.rentals.map((offer) => offer.name), ["웨이브"]);
  assert.match(detail.rentals[0].url ?? "", /^https:\/\/deep\.wavve\.com/);
  assert.deepEqual(detail.purchases.map(({ name, priceKrw }) => [name, priceKrw]), [
    ["티빙", undefined], ["Apple TV 스토어", 5000],
  ]);
  assert.equal(detail.justWatchUrl, "https://www.justwatch.com/kr");
  assert.ok(detail.purchases.every(({ logoUrl }) => logoUrl));

  const watchlist = await getWatchlistAvailability([693134]);
  assert.deepEqual(watchlist.movies["693134"]?.subscriptions, []);
  assert.deepEqual(watchlist.movies["693134"]?.purchases, []);
});

test("공식 판매 여부나 원화 가격을 확인하지 못한 서비스는 국내 구매 목록에서 제외", async () => {
  process.env.TMDB_READ_ACCESS_TOKEN = "test-tmdb-token";
  delete process.env.JUSTWATCH_PARTNER_TOKEN;
  mock.method(globalThis, "fetch", async (input: URL | string) => {
    const url = new URL(input);
    if (url.hostname === "www.tving.com") {
      return new Response("<a>구매</a>");
    }
    if (url.hostname === "itunes.apple.com") {
      return Response.json({ results: [{
        kind: "feature-movie", trackId: 1725365997, country: "USA", currency: "USD", trackPrice: 14.99,
      }] });
    }
    return Response.json({ results: { KR: { rent: [wavve] } } });
  });
  const detail = await getKoreanMovieWatchAvailability(693134);
  assert.deepEqual(detail.purchases, []);
  assert.deepEqual(detail.rentals.map(({ name }) => name), ["웨이브"]);
});

test("인터스텔라의 외부 ID로 한국 Apple 대여·구매 최저가를 찾아 재확인 때 업데이트", async () => {
  process.env.TMDB_READ_ACCESS_TOKEN = "test-tmdb-token";
  delete process.env.JUSTWATCH_PARTNER_TOKEN;
  let hasAppleRental = true;
  const appleTrack = {
    kind: "feature-movie",
    trackId: 965491522,
    country: "KOR",
    currency: "KRW",
    trackPrice: 5000,
    trackHdPrice: 6500,
    trackViewUrl: "https://itunes.apple.com/kr/movie/interstellar/id965491522?uo=4",
  };
  mock.method(globalThis, "fetch", async (input: URL | string, options?: RequestInit) => {
    const url = new URL(input);
    if (url.hostname === "www.wikidata.org") {
      assert.equal(url.searchParams.get("entity"), "Q13417189");
      assert.equal(url.searchParams.get("property"), "P6398");
      return Response.json({ claims: { P6398: [
        { rank: "normal", mainsnak: { datavalue: { value: "965491522" } } },
        { rank: "deprecated", mainsnak: { datavalue: { value: "222222222" } } },
        { rank: "normal", mainsnak: { datavalue: { value: "960891136" } } },
      ] } });
    }
    if (url.hostname === "itunes.apple.com") {
      assert.equal(url.searchParams.get("id"), "965491522,960891136");
      assert.equal(url.searchParams.get("country"), "kr");
      assert.equal(options?.cache, "no-store");
      return Response.json({ results: [
        { ...appleTrack, trackId: 960891136, currency: "USD", trackPrice: 5 },
        { ...appleTrack, trackId: 666666666, trackPrice: 100 },
        { ...appleTrack, trackRentalPrice: hasAppleRental ? 2500 : null },
      ] });
    }
    if (url.pathname.endsWith("/external_ids")) {
      assert.equal(url.pathname, "/3/movie/157336/external_ids");
      return Response.json({ wikidata_id: "Q13417189" });
    }
    return Response.json({ results: { KR: { flatrate: [netflix], link } } });
  });

  const detail = await getKoreanMovieWatchAvailability(157336);
  assert.deepEqual(detail.subscriptions.map(({ name }) => name), ["넷플릭스"]);
  assert.deepEqual(detail.rentals.map(({ name, priceKrw, url }) => [name, priceKrw, url]), [
    ["Apple TV 스토어", 2500, "https://itunes.apple.com/kr/movie/interstellar/id965491522"],
  ]);
  assert.deepEqual(detail.purchases.map(({ priceKrw }) => priceKrw), [5000]);

  hasAppleRental = false;
  const refreshed = await getKoreanMovieWatchAvailability(157336);
  assert.deepEqual(refreshed.rentals, []);
  assert.deepEqual(refreshed.purchases.map(({ priceKrw }) => priceKrw), [5000]);
});

test("JustWatch 파트너 국내 응답은 웨이브 중복을 합치고 서비스별 대여·구매 최저가만 표시", async () => {
  process.env.TMDB_READ_ACCESS_TOKEN = "test-tmdb-token";
  process.env.JUSTWATCH_PARTNER_TOKEN = "test-justwatch-token";
  const wavveOffer = {
    provider_id: 777,
    monetization_type: "rent",
    currency: "KRW",
    retail_price: 5000,
    urls: { standard_web: "https://www.wavve.com/player/movie?movieid=hd" },
  };
  mock.method(globalThis, "fetch", async (input: URL | string) => {
    const url = new URL(input);
    if (url.hostname === "apis.justwatch.com") {
      assert.equal(url.searchParams.get("token"), "test-justwatch-token");
      if (url.pathname.includes("/providers/")) {
        assert.equal(url.pathname, "/contentpartner/v2/content/providers/all/locale/ko_KR");
        return Response.json([
          { id: 777, clear_name: "wavve", icon_url: "https://images.justwatch.com/icon/123/s100" },
          { id: 14, clear_name: "YouTube", icon_url: "https://images.justwatch.com/icon/456/s100" },
        ]);
      }
      assert.equal(url.pathname, "/contentpartner/v2/content/offers/object_type/movie/id_type/tmdb/locale/ko_KR");
      assert.equal(url.searchParams.get("id"), "76341");
      return Response.json({
        full_path: "/kr/movie/mad-max-fury-road",
        offers: [
          wavveOffer,
          { ...wavveOffer, retail_price: 3500, urls: { standard_web: "https://www.wavve.com/player/movie?movieid=sd" } },
          { ...wavveOffer, retail_price: 1200, available_to: "2000-01-01" },
          { ...wavveOffer, retail_price: 10, currency: "USD" },
          { ...wavveOffer, provider_id: 14, monetization_type: "buy", retail_price: 9000,
            urls: { standard_web: "https://www.youtube.com/watch?v=movie" } },
          { ...wavveOffer, monetization_type: "flatrate" },
        ],
      });
    }
    if (url.pathname.endsWith("/external_ids")) {
      return Response.json({ wikidata_id: null });
    }
    return Response.json({ results: { KR: { flatrate: [netflix], rent: [wavve] } } });
  });

  const detail = await getKoreanMovieWatchAvailability(76341);
  assert.equal(detail.justWatchUrl, "https://www.justwatch.com/kr/movie/mad-max-fury-road");
  assert.deepEqual(detail.subscriptions.map(({ name }) => name), ["넷플릭스"]);
  assert.deepEqual(detail.rentals.map(({ name, priceKrw, url }) => [name, priceKrw, url]), [
    ["웨이브", 3500, "https://www.wavve.com/player/movie?movieid=sd"],
  ]);
  assert.deepEqual(detail.purchases.map(({ name, priceKrw }) => [name, priceKrw]), [["YouTube", 9000]]);
});

test("오디세이는 한국 데이터와 파트너 토큰이 없어도 YouTube 본편을 구매 행에만 표시", async () => {
  process.env.TMDB_READ_ACCESS_TOKEN = "test-tmdb-token";
  delete process.env.JUSTWATCH_PARTNER_TOKEN;
  const fetchMock = mock.method(globalThis, "fetch", async (input: URL | string) => {
    const url = new URL(input);
    assert.equal(url.hostname, "api.themoviedb.org");
    if (url.pathname.endsWith("/external_ids")) {
      return Response.json({ wikidata_id: null });
    }
    return Response.json({ results: { US: { flatrate: [netflix] } } });
  });

  const detail = await getKoreanMovieWatchAvailability(1368337);
  assert.deepEqual(fetchMock.mock.calls.map(({ arguments: [input] }) => getRequestUrl(input).hostname), [
    "api.themoviedb.org", "api.themoviedb.org", "api.themoviedb.org",
  ]);
  assert.deepEqual(detail.subscriptions, []);
  assert.deepEqual(detail.rentals, []);
  assert.deepEqual(detail.purchases.map(({ name, priceKrw, url }) => [name, priceKrw, url]), [
    ["YouTube 영화", undefined, "https://www.youtube.com/watch?v=wil436hZdjc&gl=KR&hl=ko"],
  ]);
});

function tvingPage(pageProps: unknown) {
  const pageData = JSON.stringify({ props: { pageProps } });
  return new Response(`<script id="__NEXT_DATA__" type="application/json">${pageData}</script>`);
}

test("티빙 포인트샵은 제목·제작 연도·상영 시간이 맞는 작품의 현재 구매만 표시", async () => {
  process.env.TMDB_READ_ACCESS_TOKEN = "test-tmdb-token";
  delete process.env.JUSTWATCH_PARTNER_TOKEN;
  const saleContentId = "M000380403";
  const remakeContentId = "M000210403";
  let isOnSale = true;

  mock.method(globalThis, "fetch", async (input: URL | string, options?: RequestInit) => {
    const url = new URL(input);
    if (url.hostname === "www.tving.com") {
      if (url.pathname === "/more/special/SP0214") {
        return tvingPage({ dehydratedState: { queries: [{
          queryKey: ["/bff/web/v3/more/special/SP0214"],
          state: { data: { pages: [{ data: { bands: [{ items: [remakeContentId, saleContentId].map((code) =>
            ({ code, title: "테넷", label: { isTvod: true } }),
          ) }] } }] } },
        }] } });
      }

      assert.equal(options?.cache, "no-store");
      const contentId = url.pathname.split("/").at(-1);
      return tvingPage({
        programCode: contentId,
        contentType: "movie",
        isPreRelease: false,
        contentResultCtaText: "로그인하고 구매하기",
        saleStatus: contentId === remakeContentId || isOnSale ? 1 : 0,
        contentInfo: {
          code: contentId, title: "테넷", product_year: contentId === remakeContentId ? 2012 : 2020, duration: 9000,
        },
      });
    }
    if (url.pathname === "/3/movie/577922") {
      return Response.json({
        id: 577922, title: "테넷", original_title: "Tenet", release_date: "2020-08-26",
        vote_average: 7.2, vote_count: 100, genres: [], runtime: 150, credits: { crew: [] },
      });
    }
    if (url.pathname.endsWith("/external_ids")) {
      return Response.json({ wikidata_id: null });
    }
    return Response.json({ results: { KR: { flatrate: [wavve] } } });
  });

  const detail = await getKoreanMovieWatchAvailability(577922);
  assert.deepEqual(detail.subscriptions.map(({ name }) => name), ["웨이브"]);
  assert.deepEqual(detail.purchases.map(({ name, url }) => [name, url]), [
    ["티빙", "https://www.tving.com/contents/M000380403"],
  ]);

  isOnSale = false;
  const refreshed = await getKoreanMovieWatchAvailability(577922);
  assert.deepEqual(refreshed.purchases, []);
});

test("TMDB 어디에서 볼 수 있나 응답의 한국 YouTube 구매와 국내 OTT 구독을 각각 표시", async () => {
  mockTmdb({ results: {
    KR: { flatrate: [netflix, tving], buy: [{ provider_id: 192, provider_name: "YouTube" }] },
    US: { rent: [{ provider_id: 192, provider_name: "YouTube" }] },
  } });
  const availability = await fetchKoreanWatchAvailability(577922);
  assert.deepEqual(availability.subscriptions.map(({ name }) => name), ["넷플릭스", "티빙"]);
  assert.deepEqual(availability.purchases.map(({ name }) => name), ["YouTube 영화"]);
  assert.deepEqual(availability.rentals, []);
});

test("호프의 확인된 한국 넷플릭스 구독은 공개일부터 보완하고 만료 시 원본 편성으로 복귀", async () => {
  const hopeMovieId = 1058424;
  const officialUrl = "https://www.netflix.com/kr/title/83253142";
  const releasedAt = Date.parse("2026-12-09T00:00:00+09:00");
  const verifiedUntil = Date.parse("2026-12-16T00:00:00+09:00");
  const netflixSubscriptions = new Set([8]);
  mockTmdb({ results: { US: { flatrate: [netflix] } } });

  const beforeRelease = await fetchKoreanWatchAvailability(hopeMovieId, () => releasedAt - 1);
  assert.deepEqual(beforeRelease.subscriptions, []);

  const recentlyVerified = await fetchKoreanWatchAvailability(hopeMovieId, () => releasedAt);
  assert.deepEqual(recentlyVerified.subscriptions.map(({ serviceId, url }) => [serviceId, url]), [
    [8, officialUrl],
  ]);
  assert.equal(matchesWatchSubscriptions(recentlyVerified, netflixSubscriptions, releasedAt), true);

  const justBeforeExpiry = await fetchKoreanWatchAvailability(hopeMovieId, () => verifiedUntil - 1);
  assert.equal(Date.parse(justBeforeExpiry.expiresAt), verifiedUntil);
  assert.equal(matchesWatchSubscriptions(justBeforeExpiry, netflixSubscriptions, verifiedUntil), false);
  const expired = await fetchKoreanWatchAvailability(hopeMovieId, () => verifiedUntil);
  assert.deepEqual(expired.subscriptions, []);

  mock.restoreAll();
  mockTmdb({ results: { KR: { flatrate: [netflix] } } });
  for (const readTime of [releasedAt, verifiedUntil]) {
    const fromCatalog = await fetchKoreanWatchAvailability(hopeMovieId, () => readTime);
    assert.deepEqual(fromCatalog.subscriptions.map(({ serviceId, url }) => [serviceId, url]), [
      [8, officialUrl],
    ]);
    assert.equal(Date.parse(fromCatalog.expiresAt), readTime + WATCH_PROVIDER_FRESHNESS_MS);
  }
});

test("Watchmode는 한국 시청처와 링크를 보완하고 다음 날 없어진 편성을 제거", async () => {
  process.env.TMDB_READ_ACCESS_TOKEN = "test-tmdb-token";
  process.env.WATCHMODE_API_KEY = "test-watchmode-korean-catalog";
  let nowMs = Date.parse("2026-12-10T12:00:00+09:00");
  let watchmodeLookups = 0;
  let includesNetflix = true;
  const netflixUrl = "https://www.netflix.com/kr/title/12345678";
  const tvingUrl = "https://www.tving.com/contents/M000312345";
  const tvingPurchase = { source_id: 902, name: "TVING", type: "buy", region: "KR", web_url: tvingUrl };

  mock.method(globalThis, "fetch", async (input: URL | string, options?: RequestInit) => {
    const url = new URL(input);
    if (url.hostname === "api.watchmode.com") {
      watchmodeLookups += 1;
      assert.equal(url.pathname, "/v1/title/movie-577922/sources/");
      assert.equal(url.search, "?regions=KR");
      assert.equal(new Headers(options?.headers).get("X-API-Key"), "test-watchmode-korean-catalog");
      const sources = [
        { ...tvingPurchase, price: 4.99 },
        { ...tvingPurchase, source_id: 903, name: "wavve", type: "rent", price: 4.99, currency: "USD",
          web_url: "javascript:alert(1)" },
        { ...tvingPurchase, source_id: 904, name: "YouTube", region: "US" },
        { ...tvingPurchase, source_id: 905, name: "YouTube", type: "tve" },
      ];
      if (includesNetflix) {
        sources.push({ ...tvingPurchase, source_id: 901, name: "Netflix", type: "sub", web_url: netflixUrl });
      }
      return Response.json(sources);
    }
    return Response.json({ results: { KR: { flatrate: [wavve], buy: [tving] } } });
  });

  const readSnapshot = () => fetchKoreanWatchAvailability(577922, () => nowMs);
  const [snapshot, duplicate] = await Promise.all([readSnapshot(), readSnapshot()]);
  assert.equal(watchmodeLookups, 1);
  assert.deepEqual(snapshot, duplicate);
  assert.equal(snapshot.usesWatchmode, true);
  assert.deepEqual(snapshot.subscriptions.map(({ serviceId, url }) => [serviceId, url]), [
    [356, undefined], [8, netflixUrl],
  ]);
  assert.deepEqual(snapshot.purchases.map(({ name, url, priceKrw }) => [name, url, priceKrw]), [
    ["티빙", tvingUrl, undefined],
  ]);
  assert.equal(snapshot.rentals[0]?.url, undefined);
  assert.equal(snapshot.rentals[0]?.priceKrw, undefined);
  assert.equal(matchesWatchSubscriptions(snapshot, new Set([8]), nowMs), true);

  const watchmodeSnapshotMs = 24 * 60 * 60 * 1_000;
  includesNetflix = false;
  nowMs += watchmodeSnapshotMs - 1;
  const beforeRefresh = await readSnapshot();
  assert.equal(watchmodeLookups, 1);
  assert.equal(Date.parse(beforeRefresh.expiresAt), nowMs + 1);

  nowMs += 1;
  const refreshed = await readSnapshot();
  assert.equal(watchmodeLookups, 2);
  assert.deepEqual(refreshed.subscriptions.map(({ serviceId }) => serviceId), [356]);
  assert.equal(matchesWatchSubscriptions(refreshed, new Set([8]), nowMs), false);
});

test("Watchmode 국내 웨이브의 통화 없는 최저 대여가와 구매가를 각각 원으로 표시", async () => {
  process.env.TMDB_READ_ACCESS_TOKEN = "test-tmdb-token";
  process.env.WATCHMODE_API_KEY = "test-watchmode-wavve-prices";
  const wavveUrl = "https://www.wavve.com/player/movie?movieid=MV_CD01_WR0000011261";
  const wavveRental = { source_id: 515, name: "wavve", region: "KR", type: "rent", web_url: wavveUrl };

  mock.method(globalThis, "fetch", async (input: URL | string) => {
    if (new URL(input).hostname === "api.watchmode.com") {
      return Response.json([
        { ...wavveRental, price: 2_750, format: "HD" },
        { ...wavveRental, price: 1_320, format: "SD" },
        { ...wavveRental, price: 4_950, type: "buy", currency: null },
        { ...wavveRental, price: 500, currency: "USD" },
        { ...wavveRental, price: 500, region: "US" },
        { ...wavveRental, price: 500, source_id: 999 },
        { ...wavveRental, price: 500, web_url: "https://www.wavve.com.example.com/movie" },
        { ...wavveRental, price: 0 },
        { ...wavveRental, price: 1_320.5 },
        { ...wavveRental, price: 9_900, type: "sub" },
      ]);
    }
    return Response.json({ results: { KR: { rent: [wavve] } } });
  });

  const availability = await fetchKoreanWatchAvailability(27205);
  assert.deepEqual(availability.rentals.map(({ name, url, priceKrw }) => [name, url, priceKrw]), [
    ["웨이브", wavveUrl, 1_320],
  ]);
  assert.deepEqual(availability.purchases.map(({ name, url, priceKrw }) => [name, url, priceKrw]), [
    ["웨이브", wavveUrl, 4_950],
  ]);
  assert.deepEqual(availability.subscriptions.map(({ priceKrw }) => priceKrw), [undefined]);
});

test("Watchmode 호출 오류가 나도 TMDB 한국 편성을 표시", async () => {
  process.env.TMDB_READ_ACCESS_TOKEN = "test-tmdb-token";
  process.env.WATCHMODE_API_KEY = "test-watchmode-request-error";
  const fetchMock = mock.method(globalThis, "fetch", async (input: URL | string) => {
    if (new URL(input).hostname === "api.watchmode.com") {
      return new Response(null, { status: 429 });
    }
    return Response.json({ results: { KR: { flatrate: [netflix] } } });
  });

  const snapshot = await fetchKoreanWatchAvailability(157336);
  assert.deepEqual(snapshot.subscriptions.map(({ name }) => name), ["넷플릭스"]);
  assert.equal(snapshot.usesWatchmode, undefined);
  assert.equal(fetchMock.mock.calls.length, 2);
});

function regionalRequest(path: string, detectedCountry = "CA") {
  return new Request("http://localhost/api/" + path, {
    headers: { "x-vercel-ip-country": detectedCountry },
  });
}

test("해외 상세는 국가별 TMDB 편성과 개봉일만 조회하고 한국 가격·파트너 링크를 합치지 않는다", async () => {
  process.env.TMDB_READ_ACCESS_TOKEN = "test-tmdb-token";
  process.env.WATCHMODE_API_KEY = "test-regional-watchmode";
  process.env.JUSTWATCH_PARTNER_TOKEN = "test-regional-justwatch";
  const sourceUrl = "https://www.themoviedb.org/movie/1368337/watch?locale=US";
  const paths: string[] = [];
  mock.method(globalThis, "fetch", async (input: URL | string) => {
    const url = new URL(input);
    paths.push(url.hostname + url.pathname);
    if (url.pathname.endsWith("/release_dates")) {
      return Response.json({ results: [] });
    }
    return Response.json({ results: {
      KR: { flatrate: [tving], buy: [wavve], link },
      US: { flatrate: [netflix], rent: [netflix], link: sourceUrl },
      CA: { flatrate: [netflixWithAds] },
    } });
  });

  const response = await getMovieProviders(regionalRequest("movies/1368337/watch-providers?region=US"), {
    params: Promise.resolve({ id: "1368337" }),
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  const detail: MovieWatchAvailability = await response.json();
  assert.equal(detail.region, "US");
  assert.equal(detail.theatricalReleaseDate, null);
  assert.deepEqual(detail.subscriptions.map(provider => provider.name), ["Netflix"]);
  assert.deepEqual(detail.purchases, []);
  assert.equal(detail.rentals[0].priceKrw, undefined);
  assert.equal(detail.rentals[0].url, undefined);
  assert.equal(detail.usesWatchmode, undefined);
  assert.equal(detail.sourceUrl, sourceUrl);
  assert.equal(detail.justWatchUrl, "https://www.justwatch.com/");
  assert.deepEqual(paths.sort(), [
    "api.themoviedb.org/3/movie/1368337/release_dates",
    "api.themoviedb.org/3/movie/1368337/watch/providers",
  ]);
});

test("개봉일 조회가 실패해도 자동 감지한 국가의 시청처와 해당 국가 링크는 반환한다", async () => {
  process.env.TMDB_READ_ACCESS_TOKEN = "test-tmdb-token";
  const fetchMock = mock.method(globalThis, "fetch", async (input: URL | string) => {
    if (new URL(input).pathname.endsWith("/release_dates")) {
      return Response.json({}, { status: 503 });
    }
    return Response.json({ results: {
      CA: { flatrate: [netflix], link: "https://www.themoviedb.org/movie/1058424/watch" },
      KR: { flatrate: [tving] },
    } });
  });
  const response = await getMovieProviders(regionalRequest("movies/1058424/watch-providers?region=auto"), {
    params: Promise.resolve({ id: "1058424" }),
  });
  const detail: MovieWatchAvailability = await response.json();
  assert.equal(response.status, 200);
  assert.equal(detail.region, "CA");
  assert.equal(Object.hasOwn(detail, "theatricalReleaseDate"), false);
  assert.equal(detail.sourceUrl, "https://www.themoviedb.org/movie/1058424/watch?locale=CA");
  assert.equal(detail.subscriptions[0].name, "Netflix");
  assert.equal(detail.subscriptions[0].url, undefined);
  assert.equal(fetchMock.mock.calls.length, 2);
});

test("기존 요청은 해외 IP에서도 한국 상세·목록·서비스를 제공하고 개봉일을 따로 요청하지 않는다", async () => {
  delete process.env.JUSTWATCH_PARTNER_TOKEN;
  delete process.env.WATCHMODE_API_KEY;
  const fetchMock = mockTmdb({ results: {
    KR: { flatrate: [netflix], link },
    CA: { flatrate: [netflixWithAds] },
  } });
  const response = await getMovieProviders(regionalRequest("movies/157336/watch-providers"), {
    params: Promise.resolve({ id: "157336" }),
  });
  const detail: MovieWatchAvailability = await response.json();
  assert.equal(detail.region, "KR");
  assert.equal(detail.subscriptions[0].name, "넷플릭스");
  assert.equal(detail.sourceUrl, link);
  assert.equal(detail.justWatchUrl, "https://www.justwatch.com/kr");
  assert.equal(Object.hasOwn(detail, "theatricalReleaseDate"), false);
  assert.ok(Date.parse(detail.expiresAt) > Date.parse(detail.checkedAt));

  const list: WatchlistAvailabilityResponse =
    await (await getWatchlistProviders(regionalRequest("watch-providers?ids=157336"))).json();
  assert.equal(list.movies["157336"]?.subscriptions[0].id, 8);
  assert.equal(list.region, "KR");
  assert.equal(fetchMock.mock.calls.some(call =>
    getRequestUrl(call.arguments[0]).pathname.endsWith("/release_dates"),
  ), false);

  mock.restoreAll();
  const servicesMock = mockTmdb({ results: [tving] });
  const catalog = await (await getServices()).json();
  assert.equal(catalog.services[0].name, "티빙");
  assert.equal(catalog.region, "KR");
  assert.equal(getRequestUrl(servicesMock.mock.calls[0].arguments[0]).searchParams.get("watch_region"), "KR");
});

test("같은 영화의 동시 요청은 국가별로만 합치고 선택 국가에 편성이 없으면 빈 목록을 반환한다", async () => {
  delete process.env.WATCHMODE_API_KEY;
  const fetchMock = mockTmdb({ results: {
    KR: { flatrate: [wavve] },
    US: { flatrate: [netflix], link },
    CA: { flatrate: [netflixWithAds] },
  } });
  async function readList(region: string): Promise<WatchlistAvailabilityResponse> {
    const response = await getWatchlistProviders(regionalRequest("watch-providers?ids=1058424&region=" + region));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    return response.json();
  }
  const [us, canada, duplicate, missing] = await Promise.all([
    readList("US"), readList("auto"), readList("CA"), readList("JP"),
  ]);
  assert.equal(fetchMock.mock.calls.length, 3);
  assert.equal(us.movies["1058424"]?.subscriptions[0].id, 8);
  assert.equal(us.movies["1058424"]?.subscriptions[0].url, undefined);
  assert.equal(us.movies["1058424"]?.sourceUrl, null);
  assert.equal(canada.region, "CA");
  assert.equal(canada.movies["1058424"]?.region, "CA");
  assert.equal(canada.movies["1058424"]?.subscriptions[0].id, 1796);
  assert.deepEqual(duplicate, canada);
  assert.equal(missing.region, "JP");
  assert.deepEqual(missing.movies["1058424"]?.subscriptions, []);
  assert.equal(missing.movies["1058424"]?.sourceUrl, null);
  assert.ok(fetchMock.mock.calls.every(call =>
    getRequestUrl(call.arguments[0]).pathname.endsWith("/watch/providers"),
  ));
});

test("서비스 목록의 watch_region을 국가별로 구분하고 다른 국가 전용 서비스는 숨긴다", async () => {
  const fetchMock = mockTmdb({ results: [
    { ...netflixWithAds, display_priorities: { US: 1, CA: 1 } },
    { ...netflix, display_priorities: { US: 0, CA: 0 } },
    { ...tving, display_priorities: { KR: 0 } },
  ] });
  const us = await getServices(regionalRequest("watch-providers/services?region=US"));
  const canada = await getServices(regionalRequest("watch-providers/services?region=auto"));
  const missing = await getServices(regionalRequest("watch-providers/services?region=JP"));
  const catalog = await us.json();
  assert.equal(catalog.region, "US");
  assert.deepEqual(catalog.services.map((service: { name: string }) => service.name), ["Netflix"]);
  assert.equal((await canada.json()).region, "CA");
  assert.deepEqual((await missing.json()).services, []);
  assert.deepEqual(fetchMock.mock.calls.map(call =>
    getRequestUrl(call.arguments[0]).searchParams.get("watch_region"),
  ), ["US", "CA", "JP"]);
});

test("잘못되거나 중복된 국가 코드는 시청처·개봉일을 요청하기 전에 거절한다", async () => {
  const fetchMock = mockTmdb({});
  for (const query of ["region=ZZ", "region=KR&region=US"]) {
    const responses = await Promise.all([
      getMovieProviders(regionalRequest("movies/1/watch-providers?" + query), {
        params: Promise.resolve({ id: "1" }),
      }),
      getWatchlistProviders(regionalRequest("watch-providers?ids=1&" + query)),
      getServices(regionalRequest("watch-providers/services?" + query)),
    ]);
    for (const response of responses) {
      assert.equal(response.status, 400);
      assert.equal((await response.json()).error.code, "INVALID_REGION");
    }
  }
  assert.equal(fetchMock.mock.calls.length, 0);
});

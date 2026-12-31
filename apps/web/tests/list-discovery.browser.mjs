import assert from "node:assert/strict";

const listId = "bong-joon-ho";
const listLinks = '[data-list-browser] a:is([href^="/directors/"], [href^="/awards/"])';
const listLink = `[data-list-browser] a[href="/directors/${listId}"]`;
const directorPages = 'nav[aria-label="감독별 장편 영화 페이지"]';
const directorShortcuts = 'nav[aria-label="감독별 장편 영화 페이지 바로가기"]';
const moviePages = 'nav[aria-label="영화 목록 페이지"]';
const movieShortcuts = 'nav[aria-label="영화 목록 페이지 바로가기"]';
const savedPages = 'nav[aria-label="저장한 리스트 페이지"]';
const savedShortcuts = 'nav[aria-label="저장한 리스트 페이지 바로가기"]';
const savedLinks = '[data-list-browser] a[href^="#saved-lists/"]';
const savedLink = `a[href="#saved-lists/${listId}"]`;
const saveButton = '[data-list-detail] button[aria-label="리스트 저장"]';
const removeButton = '[data-list-detail] button[aria-label="리스트 저장 해제"]';
const parasiteTile = '[data-list-movie="496243"]';
const mickeyTile = '[data-list-movie="696506"]';
const authOrigin = "http://127.0.0.1:4628";
const token = "list-discovery-fixture-only";
const user = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "viewer@example.invalid",
  created_at: "2026-01-01T00:00:00Z",
  app_metadata: {},
  user_metadata: {},
};

async function withListPage(browser, base, viewport, check) {
  const { origin, hostname } = new URL(base);
  assert.ok(["127.0.0.1", "localhost"].includes(hostname), "Use the local test app");
  const context = await browser.createBrowserContext();
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    await page.setViewport(viewport);
    await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
    await page.setBypassServiceWorker(true);
    await page.setCacheEnabled(false);
    await page.setRequestInterception(true);
    await check(page, origin);
  } finally {
    await context.close();
  }
}

async function activate(page, selector) {
  const element = await page.waitForSelector(selector, { visible: true });
  await element.evaluate(async node => {
    node.scrollIntoView({ block: "center", behavior: "instant" });
    // 연대 필터로 목록이 짧아지면 다음 프레임에서 스크롤 위치가 보정된다.
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  if (page.viewport().hasTouch) await element.tap();
  else await element.click();
}

async function openListFromCardCorner(page, selector) {
  const link = await page.waitForSelector(selector, { visible: true });
  const { x, y, target } = await link.evaluate(async node => {
    // 하단 페이지 이동으로 예약된 스크롤이 끝난 뒤 카드의 위치를 잰다.
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    node.scrollIntoView({ block: "center", behavior: "instant" });
    const card = node.closest("article").getBoundingClientRect();
    // 이전 북마크 버튼 중앙을 눌러도 상세 링크가 열려야 한다.
    const x = card.right - 25;
    const y = card.top + 25;
    return { x, y, target: node.contains(document.elementFromPoint(x, y)) };
  });
  assert.ok(target, `Card corner is outside the link for ${selector}`);
  if (page.viewport().hasTouch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

async function checkWidth(page, selector) {
  const widths = await page.$eval(selector, async section => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(resolve));
    return {
      page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      section: section.scrollWidth - section.clientWidth,
    };
  });
  assert.ok(widths.page <= 1 && widths.section <= 1,
    `${selector} overflows at ${page.viewport().width}px, ${JSON.stringify(widths)}`);
}

async function checkCompactCards(page, selector, expectedPosterCount) {
  await checkWidth(page, "[data-list-browser]");
  // 모션 줄이기에서도 보기 전환 직후 한 프레임 동안 기존 여백이 남을 수 있다.
  await page.$$eval(selector, async links => {
    const transitions = links.flatMap(link => link.closest("article").getAnimations({ subtree: true }));
    await Promise.allSettled(transitions.map(transition => transition.finished));
  });
  const cards = await page.$$eval(selector, links => links.map(link => {
    const card = link.closest("article");
    const caption = link.querySelector("h3").parentElement.getBoundingClientRect();
    const progress = link.lastElementChild.getBoundingClientRect();
    const bar = link.lastElementChild.lastElementChild.getBoundingClientRect();
    const posters = [...link.querySelectorAll("img")].map(image => image.getBoundingClientRect());
    const posterGaps = posters.slice(1).map((poster, index) => poster.left - posters[index].right);
    const captionGaps = posters.map(poster => Math.max(caption.top - poster.bottom, caption.left - poster.right));
    return {
      id: link.getAttribute("href"),
      visibleBar: bar.width >= progress.width - 1 && bar.height >= 6,
      count: posters.length,
      hasButton: !!card.querySelector("button"),
      fits: card.scrollWidth <= card.clientWidth + 1 && caption.width > 0,
      postersVisible: posters.every(poster => poster.width > 0 && poster.height > 0),
      posterGaps,
      captionGaps,
      progressGap: progress.top - caption.bottom,
    };
  }));
  assert.ok(cards.length > 0, `No list cards for ${selector}`);
  for (const card of cards) {
    assert.equal(card.count, card.id === "/awards/biff" ? 2 : expectedPosterCount, card.id);
    assert.equal(card.hasButton, false, `Unexpected button on list card ${card.id}`);
    assert.ok(card.fits, `Card overflows or title has no width on ${card.id}`);
    assert.ok(card.postersVisible, `Missing thumbnail on ${card.id}`);
    assert.ok(card.posterGaps.every(gap => gap >= 4), `Tight poster spacing on ${card.id}: ${card.posterGaps}`);
    assert.ok(card.captionGaps.every(gap => gap >= 12), `Tight caption spacing on ${card.id}: ${card.captionGaps}`);
    assert.ok(card.progressGap >= 12, `Tight progress spacing on ${card.id}: ${card.progressGap}`);
    assert.ok(card.visibleBar, `Missing full-width progress bar on ${card.id}`);
  }
}

async function checkDirectorPage(page, expectedCount, expectedId) {
  await page.waitForSelector(`[data-list-browser] a[href="/directors/${expectedId}"]`, { visible: true });
  const links = await page.$$eval(listLinks, anchors => anchors.map(anchor => anchor.getAttribute("href")));
  const awards = [
    "oscars", "blue-dragon", "baeksang", "golden-globes", "bafta", "japan-academy", "buil", "annie",
    "cannes", "venice", "berlin", "sundance", "biff", "bifan",
  ];
  const headings = await page.$$eval("[data-list-browser] section h2", nodes => nodes.map(node => node.textContent.trim()));
  assert.deepEqual(headings.filter(text => /^(영화 시상식|영화제)/.test(text)), ["영화 시상식 8", "영화제 6"]);
  for (const id of awards) {
    assert.ok(links.includes("/awards/" + id), `Missing award list ${id}`);
  }
  assert.equal(links.length, expectedCount + awards.length);
  await checkCompactCards(page, listLinks, 3);
  return links;
}

async function checkMovieRows(page, expectedCount) {
  const widths = await page.$$eval("[data-list-movie]", rows => rows.map(row => {
    const poster = row.querySelector('img[loading="lazy"]');
    return poster?.getBoundingClientRect().width ?? 0;
  }));
  assert.equal(widths.length, expectedCount);
  assert.ok(widths.every(width => width >= 36 && width <= 60), `Unexpected row poster widths: ${widths}`);
}

async function checkPageControls(page, selector, currentPage, totalPages) {
  await checkWidth(page, selector);
  const controls = await page.$eval(selector, nav => {
    const buttons = [...nav.querySelectorAll("button")];
    return {
      labels: buttons.map(button => button.getAttribute("aria-label")),
      disabled: buttons.map(button => button.disabled),
      width: nav.getBoundingClientRect().width,
      height: nav.getBoundingClientRect().height,
      smallestWidth: Math.min(...buttons.map(button => button.getBoundingClientRect().width)),
      smallestHeight: Math.min(...buttons.map(button => button.getBoundingClientRect().height)),
    };
  });
  assert.deepEqual(controls.labels, ["이전 페이지", `전체 ${totalPages}페이지 중 ${currentPage}페이지, 페이지 이동`, "다음 페이지"]);
  assert.deepEqual(controls.disabled, [currentPage === 1, false, currentPage === totalPages]);
  assert.ok(controls.smallestWidth >= 44 && controls.smallestHeight >= 44, JSON.stringify(controls));
  assert.ok(controls.height <= 50, JSON.stringify(controls));
  return controls.width;
}

const pageField = 'dialog[open] input[aria-label="이동할 페이지 번호"]';

async function openPageJump(page, selector) {
  await activate(page, selector + ' button[aria-haspopup="dialog"]');
  await page.waitForSelector(pageField + ":focus", { visible: true });
}

async function jumpToPage(page, selector, number) {
  await openPageJump(page, selector);
  await page.keyboard.type(String(number));
  await activate(page, 'dialog[open] button[type="submit"]');
  await page.waitForSelector(pageField, { hidden: true });
}

// 실제 목록이 작아도 80페이지에서 버튼 수와 폭이 유지되는지 확인한다.
async function checkLargeDirectorList(browser, base, viewport) {
  await withListPage(browser, base, viewport, async (page, origin) => {
    const curated = Array.from({ length: 949 }, (_, index) => ({
      id: `director-${index + 1}`, kind: "director", title: `감독 ${index + 1}의 영화들`,
      ownerName: "무비모", description: "", itemCount: 1, watchedCount: 0, likedCount: 0, saved: false, posters: [],
    }));
    let overviewRequests = 0;
    page.on("request", request => {
      const url = new URL(request.url());
      if (url.origin !== origin || request.method() !== "GET") return request.abort("blockedbyclient");
      if (url.pathname !== "/api/list-discovery") return request.continue();
      overviewRequests++;
      return request.respond({
        contentType: "application/json",
        body: JSON.stringify({ curated, members: [], saved: [], recommended: [] }),
      });
    });
    await page.goto(origin + "/app#lists", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(directorShortcuts, { visible: true });
    const width = await checkPageControls(page, directorShortcuts, 1, 80);
    const initialRequests = overviewRequests;
    await openPageJump(page, directorShortcuts);
    await page.keyboard.type("81");
    await page.waitForSelector('dialog[open] [role="alert"]', { visible: true });
    assert.equal(await page.$eval('dialog[open] button[type="submit"]', button => button.disabled), true);
    await page.keyboard.press("Escape");
    await page.waitForSelector(pageField, { hidden: true });
    await checkPageControls(page, directorShortcuts, 1, 80);
    await jumpToPage(page, directorShortcuts, 40);
    await page.waitForSelector('a[href="/directors/director-469"]');
    assert.equal(await checkPageControls(page, directorShortcuts, 40, 80), width);
    await openPageJump(page, directorPages);
    await page.keyboard.type("80");
    await page.keyboard.press("Enter");
    await page.waitForSelector('a[href="/directors/director-949"]');
    assert.equal(await page.$$eval(listLinks, links => links.length), 1);
    assert.equal(await checkPageControls(page, directorShortcuts, 80, 80), width);
    assert.equal(await checkPageControls(page, directorPages, 80, 80), width);
    await checkWidth(page, "[data-list-browser]");
    await activate(page, directorShortcuts + ' button[aria-label="이전 페이지"]');
    await page.waitForSelector('a[href="/directors/director-937"]');
    await checkPageControls(page, directorShortcuts, 79, 80);
    assert.equal(overviewRequests, initialRequests);
  });
}

async function checkCannesHeader(page) {
  const header = await page.$eval("[data-list-detail]", detail => {
    const firstMovie = detail.querySelector("[data-list-movie]");
    const login = [...detail.querySelectorAll("button")].find(button =>
      button.innerText.includes("로그인하고 관람률 보기"));
    const category = detail.querySelector('button[aria-haspopup="dialog"]');
    return {
      text: detail.innerText,
      loginHeight: login?.getBoundingClientRect().height,
      descriptionSize: parseFloat(getComputedStyle(detail.querySelector("p")).fontSize),
      categoryText: category.innerText,
      categorySize: parseFloat(getComputedStyle(category).fontSize),
      firstMovieOffset: firstMovie.getBoundingClientRect().top - detail.getBoundingClientRect().top,
      firstMovieText: firstMovie.innerText,
    };
  });
  assert.equal(header.text.match(/1955–2026년/g)?.length, 1);
  assert.doesNotMatch(header.text, /—%/);
  assert.ok(header.loginHeight >= 44);
  assert.ok(header.descriptionSize >= 16);
  assert.match(header.firstMovieText, /2026\s*년?\s*수상/);
  if (page.viewport().width <= 800) {
    assert.match(header.categoryText, /황금종려상.*79편.*1955–2026년/s);
    assert.ok(header.categorySize >= 18);
    assert.ok(header.firstMovieOffset <= 390, `First movie starts ${header.firstMovieOffset}px below the heading`);
  }
}

async function checkAwardCategorySwitch(page, competitionRequests) {
  const isMobile = page.viewport().width <= 800;
  const navigation = 'nav[aria-label="시상 부문"]';
  const options = isMobile ? "dialog[open] " + navigation : navigation;
  if (isMobile) {
    await activate(page, '[data-list-detail] button[aria-haspopup="dialog"][aria-expanded="false"]');
  }
  await page.waitForSelector(options, { visible: true });
  await checkWidth(page, options);
  assert.equal(await page.$$eval(options + " a", links => links.length), 6);
  const requestCount = competitionRequests.length;
  await activate(page, options + ' a[href="/awards/oscars-adapted"]');
  const button = 'button[aria-label="2023년 아카데미 각색상 후보작 보기"]';
  await page.waitForSelector(button, { visible: true });
  assert.equal(await page.$eval('select[aria-label="수상 연대"]', select => select.value), "0");
  assert.equal(competitionRequests.length, requestCount);
  await checkWidth(page, "[data-list-detail]");
  await checkMovieRows(page, 12);
  await activate(page, button);
  await page.waitForSelector("dialog[open] li img", { visible: true });
  assert.equal(competitionRequests.at(-1), "/api/list-discovery/oscars-adapted/competitions/2023");
  assert.equal(await page.$$eval("dialog[open] li img", images => images.length), 5);
  assert.match(await page.$eval("dialog[open] li", item => item.innerText), /위민 토킹.*수상/s);
  await activate(page, 'dialog[open] button[aria-label="닫기"]');
  await page.waitForSelector("dialog[open]", { hidden: true });
}

// 비회원은 테스트 서버에서 실제 운영 목록을 읽고, 저장 요청은 서버에 전송하지 않는다.
async function checkPublicListEntry(browser, base, viewport) {
  await withListPage(browser, base, viewport, async (page, origin) => {
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("request", request => {
      const url = new URL(request.url());
      if (url.origin !== origin || request.method() !== "GET") return request.abort("blockedbyclient");
      return request.continue();
    });
    // 자바스크립트가 없어도 로딩 화면에 가려지지 않은 제목과 작품 링크가 있어야 한다.
    await page.setJavaScriptEnabled(false);
    const response = await page.goto(origin + "/directors/bong-joon-ho", { waitUntil: "domcontentloaded" });
    assert.equal(response.status(), 200);
    await page.waitForSelector(parasiteTile + ' a[href="/movies/496243"]', { visible: true });
    assert.match(await page.$eval("[data-list-detail] h1", title => title.innerText), /봉준호/);
    const login = await page.$eval('a[href^="/login"]', link => new URL(link.href).searchParams.get("next"));
    assert.equal(login, "/directors/bong-joon-ho");
    const visibleWidth = await page.$eval("[data-list-detail]", section => section.getBoundingClientRect().width);
    assert.ok(visibleWidth > 0 && visibleWidth <= viewport.width);

    await page.setJavaScriptEnabled(true);
    await page.goto(origin + "/awards/annie", { waitUntil: "domcontentloaded" });
    const categories = 'nav[aria-label="시상 부문"]';
    await page.waitForSelector(categories + "[data-ready]");
    const firstTitle = await page.title();
    await checkWidth(page, "[data-list-detail]");
    await activate(page, categories + ' a[href="/awards/annie-independent"]');
    await page.waitForFunction(() => document.querySelector('link[rel="canonical"]')?.href.endsWith("/awards/annie-independent"));
    assert.equal(page.url(), origin + "/awards/annie-independent");
    assert.notEqual(await page.title(), firstTitle);
    await page.goBack();
    await page.waitForFunction(expected => document.title === expected, {}, firstTitle);
    assert.equal(page.url(), origin + "/awards/annie");
    await activate(page, '[data-list-browser] a[href="/app#lists"]');
    await page.waitForSelector(listLink, { visible: true });
    assert.equal(page.url(), origin + "/app#lists");
    assert.match(await page.$eval('meta[name="robots"]', tag => tag.content), /noindex/);
    assert.deepEqual(errors, []);
  });
}

export async function checkListDiscovery(browser, base, viewport) {
  await checkPublicListEntry(browser, base, viewport);
  await withListPage(browser, base, viewport, async (page, origin) => {
    const writes = [];
    const competitionRequests = [];
    const listRequests = [];
    const overviewResponses = [];
    function isPreviewRequest(request) {
      const url = new URL(request.url());
      return url.pathname === "/api/list-discovery" && url.searchParams.get("view") === "preview";
    }
    let holdPreview = true;
    page.on("response", response => {
      const url = new URL(response.url());
      if (url.pathname === "/api/list-discovery") {
        overviewResponses.push([url.searchParams.get("view"), response.status()]);
      }
    });
    let simulateEditionOutage = true;
    page.on("request", request => {
      const url = new URL(request.url());
      if (url.origin !== origin) return request.abort("blockedbyclient");
      if (url.pathname === "/api/list-discovery" || url.pathname === "/api/list-discovery/cannes") {
        listRequests.push(url.pathname);
      }
      if (holdPreview && isPreviewRequest(request)) return;
      if (url.pathname.includes("/competitions/")) {
        competitionRequests.push(url.pathname);
        if (simulateEditionOutage) {
          return request.respond({ status: 503, body: "" });
        }
      }
      if (request.method() === "GET") return request.continue();
      if (url.pathname.startsWith("/api/")) writes.push(url.pathname);
      return request.abort("blockedbyclient");
    });
    const previewRequest = page.waitForRequest(isPreviewRequest);
    await page.goto(origin + "/app#discover", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("[data-list-preview]", { visible: true });
    await page.$eval("[data-list-preview]", section => section.scrollIntoView({ block: "center", behavior: "instant" }));
    const previewHeight = () => page.$eval("[data-list-preview]", section => section.getBoundingClientRect().height);
    const loadingHeight = await previewHeight();
    const pending = await previewRequest;
    holdPreview = false;
    await pending.continue();
    await page.waitForSelector('[data-list-preview] article a:is([href^="/directors/"], [href^="/awards/"])', { visible: true });
    assert.ok(Math.abs(await previewHeight() - loadingHeight) <= 1, "Loading the preview keeps the catalog in place");
    assert.equal(await page.$$eval("[data-list-preview] article", cards => cards.length), 3);
    assert.deepEqual(overviewResponses, [["preview", 200]], "Preview should not download the directory");
    assert.equal(await page.$("[data-list-preview] article button"), null);
    await checkWidth(page, "[data-list-preview]");
    await activate(page, '[data-list-preview] a[href="#lists"]');
    const firstPage = await checkDirectorPage(page, 12, listId);
    assert.deepEqual(overviewResponses, [["preview", 200], [null, 200]]);
    assert.ok(!firstPage.includes("/directors/tim-burton"));
    assert.match(await page.$eval(listLink, link => link.closest("article").innerText), /—%/);
    assert.equal(await page.$(listLink + " progress"), null, "Guests have no measured progress");
    assert.equal(await page.$(listLink + " .lucide-lock-keyhole"), null, "Public list cards do not show a lock");
    for (const [id, label, count, year = 2023, group = "후보작"] of [
      ["oscars", "아카데미 작품상", 10],
      ["blue-dragon", "청룡영화상 최우수작품상", 5],
      ["baeksang", "백상예술대상 영화부문 작품상", 5],
      ["golden-globes", "골든글로브 드라마 작품상", 6, 2026],
      ["bafta", "영국 아카데미 작품상", 5],
      ["japan-academy", "일본 아카데미 작품상", 5],
      ["buil", "부일영화상 최우수작품상", 5],
      ["annie", "애니 어워즈 장편 애니메이션상", 5],
      ["sundance", "선댄스 영화제 미국 극영화 심사위원대상", 12, 2023, "경쟁작"],
      ["biff", "부산국제영화제 부산 어워드 대상", 13, 2026, "경쟁작"],
      ["bifan", "부천국제판타스틱영화제 부천 초이스 장편 작품상", 10, 2023, "경쟁작"],
    ]) {
      const requestsBefore = competitionRequests.length;
      const awardLink = `[data-list-browser] a[href="/awards/${id}"]`;
      if (id === "oscars") await openListFromCardCorner(page, awardLink);
      else await activate(page, awardLink);
      const button = `button[aria-label="${year}년 ${label} ${group} 보기"]`;
      await page.waitForSelector(button, { visible: true });
      assert.equal(new URL(page.url()).pathname, "/awards/" + id);
      await page.waitForFunction(path => document.querySelector('link[rel="canonical"]')?.href.endsWith(path), {}, "/awards/" + id);
      assert.doesNotMatch(await page.$eval('meta[name="robots"]', tag => tag.content), /noindex/);
      await checkWidth(page, "[data-list-detail]");
      assert.equal(competitionRequests.length, requestsBefore, "No nomination data before opening the dialog");
      await activate(page, button);
      if (id === "oscars") {
        await page.waitForSelector('dialog[open] [role="alert"]', { visible: true });
        simulateEditionOutage = false;
        await activate(page, 'dialog[open] [role="alert"] button');
      }
      await page.waitForSelector("dialog[open] li img", { visible: true });
      await checkWidth(page, "dialog[open]");
      assert.equal(competitionRequests.at(-1), `/api/list-discovery/${id}/competitions/${year}`);
      const widths = await page.$$eval("dialog[open] li img", images => images.map(image => image.offsetWidth));
      assert.equal(widths.length, count);
      assert.ok(widths.every(width => width >= 36 && width <= 60));
      await activate(page, 'dialog[open] button[aria-label="닫기"]');
      await page.waitForSelector("dialog[open]", { hidden: true });
      if (id === "oscars") {
        await page.select('select[aria-label="수상 연대"]', "1930");
        await activate(page, 'button[aria-label="1930년 제2회 아카데미 작품상 후보작 보기"]');
        await page.waitForSelector("dialog[open] li img", { visible: true });
        assert.match(await page.$eval("dialog[open] li", item => item.innerText), /브로드웨이 멜로디/);
        await activate(page, 'dialog[open] button[aria-label="닫기"]');
        await page.waitForSelector("dialog[open]", { hidden: true });
        await activate(page, 'button[aria-label="1930년 제3회 아카데미 작품상 후보작 보기"]');
        await page.waitForSelector("dialog[open] li img", { visible: true });
        assert.match(await page.$eval("dialog[open] li", item => item.innerText), /서부 전선 이상 없다/);
        await activate(page, 'dialog[open] button[aria-label="닫기"]');
        await page.waitForSelector("dialog[open]", { hidden: true });
        await checkAwardCategorySwitch(page, competitionRequests);
      }
      if (id === "sundance") {
        const mobile = viewport.width <= 800;
        if (mobile) {
          await activate(page, '[data-list-detail] button[aria-haspopup="dialog"][aria-expanded="false"]');
        }
        const options = (mobile ? "dialog[open] " : "") + 'nav[aria-label="시상 부문"]';
        await page.waitForSelector(options, { visible: true });
        await checkWidth(page, options);
        assert.equal(await page.$$eval(options + " a", links => links.length), 8);
        await activate(page, options + ' a[href="/awards/sundance-audience"]');
        await activate(page, 'button[aria-label="2025년 선댄스 영화제 미국 극영화 관객상 경쟁작 보기"]');
        await page.waitForSelector("dialog[open] li img", { visible: true });
        assert.equal(competitionRequests.at(-1), "/api/list-discovery/sundance-audience/competitions/2025");
        assert.match(await page.$eval("dialog[open] li", item => item.innerText), /트윈리스.*수상/s);
        await activate(page, 'dialog[open] button[aria-label="닫기"]');
        await page.waitForSelector("dialog[open]", { hidden: true });
      }
      await activate(page, '[data-list-browser] a[href="/app#lists"]');
      await page.waitForSelector(listLink, { visible: true });
      assert.ok(overviewResponses.slice(2).every(([, status]) => status === 304),
        "Returning to an unchanged directory must not download the full response again");
    }
    await activate(page, '[data-list-browser] a[href="/awards/cannes"]');
    await page.waitForSelector('[data-list-movie="1401459"]');
    await checkWidth(page, "[data-list-detail]");
    await checkCannesHeader(page);
    await checkMovieRows(page, 12);
    await activate(page, 'button[aria-label="2026년 칸 황금종려상 경쟁작 보기"]');
    await page.waitForSelector("dialog[open] li");
    assert.equal(await page.$$eval("dialog[open] li", movies => movies.length), 22);
    assert.doesNotMatch(await page.$eval("dialog[open] ul", list => list.textContent), /내 별점/);
    await activate(page, 'dialog[open] button[aria-label="닫기"]');
    await page.waitForSelector("dialog[open]", { hidden: true });
    await page.waitForSelector(moviePages, { visible: true });
    const requestsBeforeMoviePaging = listRequests.length;
    await checkPageControls(page, movieShortcuts, 1, 7);
    await jumpToPage(page, movieShortcuts, 4);
    await checkPageControls(page, movieShortcuts, 4, 7);
    await jumpToPage(page, movieShortcuts, 7);
    await page.waitForSelector('[data-list-movie="131836"]', { visible: true });
    await checkPageControls(page, movieShortcuts, 7, 7);
    assert.equal(listRequests.length, requestsBeforeMoviePaging);
    await checkMovieRows(page, 7);
    await page.select('select[aria-label="수상 연대"]', "1990");
    await page.waitForSelector('[data-list-movie="11489"]', { visible: true });
    await checkMovieRows(page, 12);
    assert.equal(await page.$(movieShortcuts), null);
    await activate(page, 'button[aria-label="포스터 보기"]');
    await page.waitForSelector('[data-list-detail] button[aria-label="포스터 보기"][aria-pressed="true"]');
    const largePosters = await page.$$eval("[data-list-movie] img", images =>
      images.map(image => image.getBoundingClientRect().width));
    assert.equal(largePosters.length, 12);
    assert.ok(largePosters.every(width => width > 60));
    await activate(page, 'button[aria-label="목록 보기"]');
    await page.waitForSelector('[data-list-detail] button[aria-label="목록 보기"][aria-pressed="true"]');
    await checkMovieRows(page, 12);
    await page.select('select[aria-label="수상 연대"]', "0");
    await page.waitForSelector('[data-list-movie="1401459"]', { visible: true });
    await activate(page, '[data-list-browser] a[href="/app#lists"]');
    await page.waitForSelector(directorShortcuts, { visible: true });
    const requestsBeforeDirectoryPaging = listRequests.length;
    await checkPageControls(page, directorShortcuts, 1, 3);
    await activate(page, directorShortcuts + ' button[aria-label="다음 페이지"]');
    const secondPage = await checkDirectorPage(page, 12, "quentin-tarantino");
    await checkPageControls(page, directorShortcuts, 2, 3);
    await activate(page, directorPages + ' button[aria-label="다음 페이지"]');
    const thirdPage = await checkDirectorPage(page, 6, "tim-burton");
    await checkPageControls(page, directorShortcuts, 3, 3);
    assert.equal(listRequests.length, requestsBeforeDirectoryPaging);
    assert.equal(new Set([...firstPage, ...secondPage, ...thirdPage]).size, 44);
    const search = '[data-list-browser] input[type="search"]';
    await page.waitForSelector(search);
    await page.focus(search);
    await page.keyboard.sendCharacter("BIFF");
    await page.waitForSelector('[data-list-browser] a[href="/awards/biff"]', { visible: true });
    assert.equal(await page.$$eval(listLinks, links => links.length), 1);
    await activate(page, '[data-list-browser] button[aria-label="리스트 검색어 지우기"]');
    await page.focus(search);
    await page.keyboard.sendCharacter("각본상");
    const screenplay = '[data-list-browser] a[href="/awards/blue-dragon-screenplay"]';
    await page.waitForSelector(screenplay, { visible: true });
    assert.equal(await page.$$eval(listLinks, links => links.length), 10);
    await activate(page, screenplay);
    await activate(page, 'button[aria-label="2023년 청룡영화상 각본상 후보작 보기"]');
    await page.waitForSelector("dialog[open] li img", { visible: true });
    assert.match(await page.$eval("dialog[open] li", item => item.innerText), /다음 소희.*수상/s);
    await activate(page, 'dialog[open] button[aria-label="닫기"]');
    await page.waitForSelector("dialog[open]", { hidden: true });
    await activate(page, '[data-list-browser] a[href="/app#lists"]');
    await activate(page, '[data-list-browser] button[aria-label="리스트 검색어 지우기"]');
    await page.focus(search);
    await page.keyboard.sendCharacter("미야자키하야오");
    const miyazaki = '[data-list-browser] a[href="/directors/hayao-miyazaki"]';
    await page.waitForSelector(miyazaki, { visible: true });
    assert.equal(await page.$$eval(listLinks, anchors => anchors.length), 1);
    await activate(page, miyazaki);
    await page.waitForSelector('[data-list-movie="129"]', { visible: true });
    await activate(page, '[data-list-browser] a[href="/app#lists"]');
    await page.waitForSelector(miyazaki, { visible: true });
    assert.equal(await page.$eval(search, field => field.value), "미야자키하야오");
    await checkCompactCards(page, miyazaki, 3);
    const thumbnailWidth = await page.$eval(miyazaki + " img", image => image.offsetWidth);
    await activate(page, '[data-list-browser] button[aria-label="포스터 보기"]');
    await page.waitForSelector('[data-list-browser] button[aria-label="포스터 보기"][aria-pressed="true"]');
    const posterWidths = await page.$$eval(miyazaki + " img", images => images.map(image => image.offsetWidth));
    assert.equal(await page.$eval(miyazaki, link => link.closest("article").querySelector("button") !== null), false);
    assert.equal(posterWidths.length, 4);
    assert.ok(posterWidths.every(width => width > thumbnailWidth), "Poster view should enlarge covers");
    await activate(page, '[data-list-browser] button[aria-label="목록 보기"]');
    await page.waitForSelector('[data-list-browser] button[aria-label="목록 보기"][aria-pressed="true"]');
    await checkCompactCards(page, miyazaki, 3);
    await activate(page, '[aria-label="리스트 검색어 지우기"]');
    assert.deepEqual(await checkDirectorPage(page, 12, listId), firstPage);
    await page.keyboard.sendCharacter("Spielberg");
    await page.waitForSelector('[data-list-browser] a[href="/directors/steven-spielberg"]', { visible: true });
    await page.waitForSelector(miyazaki, { hidden: true });
    await activate(page, '[aria-label="리스트 검색어 지우기"]');
    await activate(page, listLink);
    await page.waitForSelector(parasiteTile, { visible: true });
    await checkWidth(page, "[data-list-detail]");
    await activate(page, saveButton);
    const title = await page.waitForSelector("dialog[open] [data-modal-title]", { visible: true });
    assert.equal(await title.evaluate(node => node.textContent.trim()), "내 리스트에 저장하기");
    assert.deepEqual(writes, [], "Guests must log in before saving a list");
  });
  await checkLargeDirectorList(browser, base, viewport);
}

function createMemberFixture(origin) {
  const headers = { "access-control-allow-origin": origin, "cache-control": "no-store" };
  const movieDefaults = {
    poster: "/images/poster-placeholder.svg", source: "tmdb", genres: [], description: "",
    director: "봉준호", runtime: null, detailLoaded: true,
  };
  const watched = { ...movieDefaults, id: "496243", title: "기생충", year: 2019 };
  const unseen = { ...movieDefaults, id: "696506", title: "미키 17", year: 2025 };
  const nominee = { ...movieDefaults, id: "504582", title: "더 휘슬러스", year: 2019 };
  const list = {
    id: listId, title: "봉준호 감독의 영화들", kind: "director", description: "",
    ownerName: "무비모", itemCount: 2, watchedCount: 1, likedCount: 1, saved: false,
    posters: [watched, unseen].map(({ id, title, poster }) => ({ id, title, poster })),
  };
  // 새로 저장하는 리스트를 포함해 13개가 되도록 기존 저장 목록을 채운다.
  const previouslySaved = Array.from({ length: 12 }, (_, index) => ({
    ...list,
    id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    title: `저장한 영화 리스트 ${index + 1}`,
    kind: "member",
    saved: true,
  }));
  const items = [
    { movie: watched, note: "", watched: true, rating: 4.5 },
    { movie: unseen, note: "", watched: false, rating: null },
  ];
  const logs = [1, 2].map(day => ({
    id: `log-${day}`, movieId: watched.id, rating: 4.5, watchedOn: `2026-04-0${day}`,
    createdAt: `2026-04-0${day}T12:00:00Z`, review: "", spoiler: false, themes: {},
  }));
  logs.push({ ...logs[0], id: "log-nominee", movieId: nominee.id, rating: 0 });
  const writes = [];
  const directoryStatuses = [];
  function intercept(request) {
    const url = new URL(request.url());
    const method = request.method();
    const { authorization, cookie } = request.headers();
    const reject = () => request.abort("blockedbyclient");
    const json = body => request.respond({ headers, contentType: "application/json", body: JSON.stringify(body) });
    if (cookie || (authorization && authorization !== "Bearer " + token)) return reject();
    if (url.origin === authOrigin && url.pathname === "/auth/v1/user") {
      if (method === "OPTIONS") return request.respond({ status: 204, headers: {
        ...headers, "access-control-allow-methods": "GET",
        "access-control-allow-headers": "authorization, apikey, x-client-info, x-supabase-api-version",
      } });
      if (method === "GET" && authorization) return json(user);
    }
    if (url.origin !== origin) return reject();
    if (!url.pathname.startsWith("/api/")) {
      if (method !== "GET" || authorization) return reject();
      return request.continue();
    }
    // 경쟁작은 비회원과 같은 공개 명단을 받고 내 별점은 관람 기록에서 읽는다.
    if (url.pathname === "/api/list-discovery/cannes/competitions/2019") {
      if (authorization || method !== "GET") return reject();
      return request.continue();
    }
    // 회원 API와 로그인 요청은 로컬 서버에도 전송하지 않는다.
    if (!authorization) return reject();
    if (method !== "GET") {
      const body = JSON.parse(request.postData() || "null");
      writes.push({ method, path: url.pathname, body });
      if (method !== "PUT" || url.pathname !== `/api/list-discovery/${listId}/saved`) return reject();
      list.saved = body.saved;
      return json({ saved: list.saved });
    }
    switch (url.pathname) {
      case "/api/list-discovery": {
        if (url.searchParams.get("view") === "preview") return json({ lists: [list] });
        const etag = list.saved ? '"saved"' : '"initial"';
        const responseHeaders = { ...headers, etag };
        if (request.headers()["if-none-match"] === etag) {
          directoryStatuses.push(304);
          return request.respond({ status: 304, headers: responseHeaders });
        }
        directoryStatuses.push(200);
        const saved = list.saved ? [list, ...previouslySaved] : previouslySaved;
        return request.respond({ headers: responseHeaders, contentType: "application/json",
          body: JSON.stringify({ curated: [list], members: [], saved, recommended: [] }) });
      }
      case `/api/list-discovery/${listId}`:
        return json({ ...list, items });
      case "/api/list-discovery/annie":
      case "/api/list-discovery/annie-independent": {
        const id = url.pathname.split("/").at(-1);
        const winners = id === "annie" ? items : [items[1]];
        return json({
          ...list, id, kind: "award", title: "애니 어워즈", itemCount: winners.length, items: winners,
          description: id === "annie" ? "장편 부문 설명입니다. 부문에 따라 설명 길이가 달라도 필터는 움직이지 않아요." : "",
          award: {
            name: "애니 어워즈", primaryId: "annie",
            categories: [
              { id: "annie", label: "장편 애니메이션상", itemCount: 2 },
              { id: "annie-independent", label: "독립 장편 애니메이션상", itemCount: 1 },
            ],
          },
        });
      }
      case "/api/list-discovery/cannes":
        return json({
          ...list, id: "cannes", kind: "award", title: "칸 황금종려상", itemCount: 1,
          items: [{ ...items[0], awardYear: 2019, competitionKey: "2019" }],
        });
      case "/api/archive/log":
        return json({
          revision: 1,
          archive: { catalog: [watched], logs: logs.filter(log => log.movieId === watched.id), watchlist: [] },
        });
      case "/api/archive":
        return json({ archive: { logs, catalog: [watched, nominee], watchlist: [] }, revision: 1 });
      case "/api/archive/discovery":
        return json({
          watchedRatings: [[watched.id, 4.5], [nominee.id, 0]], watchlistIds: [],
          revision: 1, reviewCount: 0, firstWatchedMovies: [watched, nominee],
        });
      case "/api/profile":
        return json({ id: user.id, displayName: "테스트 관객", avatarUrl: null, collectionVisibility: "private" });
      case "/api/social":
        return json({ incomingRequests: 0, incomingGroupInvitations: 0 });
      case "/api/lists":
        return json([]);
      default:
        return reject();
    }
  }
  return { writes, directoryStatuses, intercept };
}

async function checkPersistentAwardControls(page, origin, fixture) {
  const categoryBar = 'nav[aria-label="시상 부문"]';
  const filters = '[aria-label="리스트 관람 여부"]';
  const layout = '[aria-label="리스트 보기 방식"]';
  const response = Promise.withResolvers();
  page.off("request", fixture.intercept);
  page.on("request", async request => {
    if (new URL(request.url()).pathname === "/api/list-discovery/annie-independent") {
      await response.promise;
    }
    return fixture.intercept(request);
  });
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "no-preference" }]);
  await page.goto(origin + "/app#lists/annie", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(categoryBar + "[data-ready]", { visible: true });
  const controls = await page.$$(
    `[data-list-detail] h1, ${categoryBar} a, ${filters} button, ${layout} button, ${saveButton}`,
  );
  assert.equal(controls.length, 9);
  const filterOffset = () => page.$eval(filters, node => node.getBoundingClientRect().top + scrollY);
  const initialFilterOffset = await filterOffset();
  async function checkControls() {
    assert.ok(Math.abs(await filterOffset() - initialFilterOffset) <= 1, "Keep the filter row in place");
    for (const control of controls) {
      assert.ok(await control.evaluate(node => node.isConnected && node.getClientRects().length > 0),
        "The award heading and controls should remain visible without remounting");
    }
  }
  await activate(page, filters + " button:last-child");
  await page.waitForSelector(parasiteTile, { hidden: true });
  const target = categoryBar + ' a[href="/awards/annie-independent"]';
  try {
    await activate(page, target);
    await page.waitForSelector(target + '[aria-current="page"]');
    await page.waitForSelector('[data-list-detail][aria-busy="true"] [inert]');
    assert.ok(await page.$eval(saveButton, button => button.disabled), "Cannot save the previous category");
    await checkControls();
    await page.waitForFunction(selector => {
      const link = document.querySelector(selector);
      const pill = link.parentElement.querySelector("span[aria-hidden]");
      const rect = pill.getBoundingClientRect();
      return parseFloat(getComputedStyle(pill).transitionDuration) >= 0.1
        && Math.abs(rect.left - link.getBoundingClientRect().left) < 1
        && Math.abs(rect.width - link.offsetWidth) < 1;
    }, {}, target);
  } finally {
    response.resolve();
  }
  await page.waitForSelector('[data-list-detail] progress[max="1"]');
  await page.waitForSelector(saveButton + ":enabled");
  await checkControls();
  assert.ok(await page.$(filters + ' button:last-child[aria-pressed="true"]'));
  await page.goBack();
  await page.waitForSelector('[data-list-detail] progress[max="2"]');
  await checkControls();
}

// 비회원으로 시작해 이 탭의 로그인 응답만 모의로 돌려준다. 실제 인증이나 DB 쓰기는 하지 않는다.
export async function checkListLoginResume(browser, base, viewport) {
  await withListPage(browser, base, viewport, async (page, origin) => {
    const fixture = createMemberFixture(origin);
    const headers = { "access-control-allow-origin": origin, "cache-control": "no-store" };
    page.on("request", request => {
      const url = new URL(request.url());
      if (url.origin === authOrigin && url.pathname === "/auth/v1/token") {
        if (request.method() === "OPTIONS") {
          return request.respond({ status: 204, headers: {
            ...headers,
            "access-control-allow-methods": "POST",
            "access-control-allow-headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version",
          } });
        }
        assert.equal(request.method(), "POST");
        return request.respond({
          headers, contentType: "application/json",
          body: JSON.stringify({
            access_token: token, refresh_token: "unused", token_type: "bearer", expires_in: 3600, user,
          }),
        });
      }
      if (url.origin === origin && url.pathname === `/api/list-discovery/${listId}`
        && !request.headers().authorization && request.method() === "GET") {
        return request.continue();
      }
      return fixture.intercept(request);
    });

    await page.goto(origin + "/directors/" + listId, { waitUntil: "domcontentloaded" });
    await activate(page, saveButton);
    const dialog = 'dialog[open][data-history-key="moviemoLogin"]';
    await page.waitForSelector(dialog + ' input[name="email"]');
    const listTitle = await page.$eval("[data-list-detail] h1", heading => heading.innerText.trim());
    assert.ok(listTitle && (await page.$eval(dialog, node => node.innerText)).includes(listTitle));
    await page.keyboard.press("Escape");
    await page.waitForSelector(dialog, { hidden: true });
    assert.deepEqual(fixture.writes, []);

    await activate(page, saveButton);
    await page.waitForSelector(dialog + ' input[name="email"]');
    await page.type(dialog + ' input[name="email"]', user.email);
    await page.type(dialog + ' input[name="password"]', "local-fixture-only");
    assert.deepEqual(fixture.writes, []);
    await page.keyboard.press("Enter");
    await page.waitForSelector(removeButton, { visible: true });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector(removeButton, { visible: true });
    assert.deepEqual(fixture.writes, [
      { method: "PUT", path: `/api/list-discovery/${listId}/saved`, body: { saved: true } },
    ]);
  });
}

export async function checkMemberListDiscovery(browser, base, viewport) {
  await withListPage(browser, base, viewport, async (page, origin) => {
    const fixture = createMemberFixture(origin);
    page.on("request", fixture.intercept);
    await page.evaluateOnNewDocument(({ origin, token, user }) => {
      if (location.origin !== origin || window !== window.top || localStorage.length) return;
      localStorage.setItem("sb-127-auth-token", JSON.stringify({
        access_token: token, refresh_token: "unused", token_type: "bearer", user,
        expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600,
      }));
    }, { origin, token, user });
    await page.goto(origin + "/app#lists", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(listLink, { visible: true });
    assert.match(await page.$eval(listLink, link => link.closest("article").innerText), /50%/);
    await openListFromCardCorner(page, listLink);
    await page.waitForSelector(parasiteTile, { visible: true });
    assert.deepEqual(fixture.writes, [], "Opening a card must not save the list or any of its movies");
    await activate(page, '[data-list-browser] a[href="/app#lists"]');
    await page.waitForSelector(listLink, { visible: true });
    assert.deepEqual(fixture.directoryStatuses, [200, 304], "Recheck the member's directory before reuse");
    await activate(page, listLink);
    await page.waitForSelector(parasiteTile, { visible: true });
    await page.waitForSelector(mickeyTile + ' button[aria-label="미키 17 보고 싶은 영화에 담기"]', { visible: true });
    const progress = await page.$eval("[data-list-detail] progress", node => [node.value, node.max]);
    assert.deepEqual(progress, [1, 2], "Two viewings of the same movie count once");
    assert.equal(await page.$eval("[data-list-detail] progress", node => node.getAttribute("aria-valuetext")),
      "2편 중 1편 관람, 50%");
    assert.match(await page.$eval("[data-list-detail]", detail => detail.innerText), /50%/);
    const unseen = await page.waitForFunction(() =>
      [...document.querySelectorAll("[data-list-detail] button")].find(button =>
        button.textContent.trim().startsWith("안 본 영화")));
    await unseen.asElement().click();
    await page.waitForSelector(parasiteTile, { hidden: true });
    await page.waitForSelector(mickeyTile, { visible: true });
    assert.deepEqual(await page.$eval("[data-list-detail] progress", node => [node.value, node.max]), [1, 2],
      "Filtering the movies must preserve progress for the full list");
    await activate(page, saveButton);
    await page.waitForSelector(removeButton + '[aria-pressed="true"]', { visible: true });
    await activate(page, '[data-list-browser] a[href="/app#lists"]');
    await page.waitForSelector(listLink, { visible: true });
    assert.equal(await page.$("[data-list-browser] article button"), null, "Saving a list leaves the card as a single link");
    assert.deepEqual(fixture.directoryStatuses, [200, 304, 200], "Saving changes the next directory response");

    // 컬렉션을 새로 열어 서버 응답을 기준으로 목록이 복원되는지 확인한다.
    await page.goto(origin + "/app?collection=lists#collection", { waitUntil: "domcontentloaded" });
    await activate(page, 'a[href="#saved-lists"]');
    await page.waitForSelector(savedLink, { visible: true });
    await checkWidth(page, "main");
    await checkCompactCards(page, savedLinks, 2);
    assert.equal(await page.$$eval(savedLinks, links => links.length), 12);
    assert.match(await page.$eval(savedLink, link => link.closest("article").innerText), /50%/);
    await checkPageControls(page, savedShortcuts, 1, 2);
    await activate(page, savedShortcuts + ' button[aria-label="다음 페이지"]');
    await page.waitForSelector(savedLink, { hidden: true });
    assert.equal(await page.$$eval(savedLinks, links => links.length), 1);
    await activate(page, savedPages + ' button[aria-label="이전 페이지"]');
    await openListFromCardCorner(page, savedLink);
    await page.waitForSelector(removeButton, { visible: true });
    assert.equal(fixture.writes.length, 1, "Opening a saved card must preserve the bookmark");
    await activate(page, removeButton);
    await page.waitForSelector(saveButton + '[aria-pressed="false"]', { visible: true });
    assert.deepEqual(fixture.writes, [true, false].map(saved => ({
      method: "PUT", path: `/api/list-discovery/${listId}/saved`, body: { saved },
    })), "Saving a list leaves the movie watchlist and logs unchanged");

    await page.goto(origin + "/app#lists/cannes", { waitUntil: "domcontentloaded" });
    await activate(page, parasiteTile + ' button[aria-haspopup="dialog"]');
    await page.waitForSelector("dialog[open] li button", { visible: true });
    const competitors = await page.$$eval("dialog[open] li", rows => rows.map(row => row.textContent));
    assert.match(competitors[0], /기생충.*수상.*내 별점\s*4\.5/);
    assert.ok(competitors.some(row => /더 휘슬러스.*내 별점\s*0\.0/.test(row)));
    assert.equal(competitors.filter(row => row.includes("내 별점")).length, 2);
    await checkWidth(page, "dialog[open]");

    const competition = await page.$("dialog[open]");
    const winner = "dialog[open] li:first-child button";
    await activate(page, winner);
    await page.waitForSelector('dialog[data-history-key="moviemoMovie"][open]');
    await page.goBack();
    await page.waitForSelector('dialog[data-history-key="moviemoMovie"]', { hidden: true });
    assert.ok(await competition.evaluate(dialog => dialog.isConnected && dialog.open),
      "Back keeps the competition list open under the movie");
    assert.ok(await page.$eval(winner, button => document.activeElement === button));
    await page.goBack();
    await page.waitForSelector("dialog[open]", { hidden: true });
    assert.equal(new URL(page.url()).hash, "#lists/cannes");
    assert.ok(await page.$eval(parasiteTile + ' button[aria-haspopup="dialog"]', button => document.activeElement === button));
    await page.goForward();
    await page.waitForSelector(winner);
    assert.match(await page.$eval(winner, button => button.textContent), /기생충.*수상/);
    await page.goBack();
    await page.waitForSelector("dialog[open]", { hidden: true });
    await checkPersistentAwardControls(page, origin, fixture);
  });
}

// 회원이 공개를 취소한 뒤 탭으로 돌아오면 권한을 재확인하는 동안에도 메모를 숨긴다.
export async function checkWithdrawnList(browser, base, viewport) {
  await withListPage(browser, base, viewport, async (page, origin) => {
    const id = "00000000-0000-4000-8000-000000000002";
    const note = "처음 봤을 때 기억에 남은 장면";
    let withdrawn = false;
    const releaseAccessCheck = Promise.withResolvers();
    page.on("request", async request => {
      const url = new URL(request.url());
      if (url.origin !== origin || request.method() !== "GET") return request.abort("blockedbyclient");
      if (url.pathname !== "/api/list-discovery/" + id) return request.continue();
      if (withdrawn) {
        // visibilitychange와 focus로 여러 요청이 생겨도 모두 같은 권한 상태로 응답한다.
        await releaseAccessCheck.promise;
        return request.respond({ status: 404, contentType: "application/json",
          body: JSON.stringify({ error: { message: "목록을 열 수 없어요." } }) });
      }
      return request.respond({ contentType: "application/json", body: JSON.stringify({
        id, kind: "member", ownerName: "관객", title: "다시 보는 영화", description: "", saved: false,
        items: [{ movie: { id: "496243", title: "기생충", year: 2019, poster: "/images/poster-placeholder.svg" },
          note, watched: false, rating: null }],
      }) });
    });
    await page.goto(origin + "/app#lists/" + id, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(parasiteTile, { visible: true });
    assert.ok(await page.$eval(parasiteTile, (tile, text) => tile.innerText.includes(text), note));
    const otherTab = await page.browserContext().newPage();
    await otherTab.bringToFront();
    await page.waitForFunction(() => document.hidden, { polling: 100 });
    withdrawn = true;
    await page.bringToFront();
    await page.waitForSelector(parasiteTile, { hidden: true });
    assert.equal(await page.evaluate(text => document.body.innerText.includes(text), note), false);
    releaseAccessCheck.resolve();
    await page.waitForSelector('[data-list-browser] [role="alert"]', { visible: true });
    assert.equal(await page.evaluate(text => document.body.innerText.includes(text), note), false);
  });
}

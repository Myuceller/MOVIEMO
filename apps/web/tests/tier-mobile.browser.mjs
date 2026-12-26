import assert from "node:assert/strict";

const rankButtons = '[aria-label="영화를 담을 등급"] button';
const posterButton = '[data-tier-movie] button';

async function tap(page, selector) {
  const control = await page.waitForSelector(selector, { visible: true });
  await control.evaluate(element => element.scrollIntoView({ block: "center", inline: "center", behavior: "instant" }));
  await control.tap();
}

async function checkRankEditing(page) {
  const add = '::-p-aria([name="티어 추가"][role="button"])';
  const edit = '::-p-aria([name="티어 수정"][role="button"])';
  await tap(page, add);
  await tap(page, add);
  await tap(page, rankButtons + ":nth-last-child(2)");
  const selectedRank = rankButtons + '[aria-pressed="true"]';
  await page.waitForFunction(selector => document.querySelector(selector)?.textContent === "등급 8", {}, selectedRank);
  await tap(page, edit);
  await tap(page, 'button[aria-label="등급 8 삭제"]');
  await tap(page, edit);
  await tap(page, add);
  const names = await page.$$eval(rankButtons, buttons => buttons.map(button => button.textContent));
  assert.equal(new Set(names).size, names.length, "New rank names do not overlap after deleting a rank");
  assert.equal(await page.$eval(selectedRank, button => button.textContent), "미분류");
  const clipped = await page.$$eval("[data-tier-row] textarea", async inputs => {
    await document.fonts.ready;
    return inputs.filter(input => input.scrollHeight > input.clientHeight + 1).map(input => input.value);
  });
  assert.deepEqual(clipped, [], "The full rank name fits without scrolling");
}

async function addMovieFromSearch(page) {
  const picker = '[aria-label="티어표에 영화 추가"]';
  const movie = picker + ' button[aria-label="검사 영화, 2014"]';
  await page.type(picker + " input", "검사 영화");
  await page.select(picker + ' select[aria-label="개봉 연도"]', "2014");
  await page.select(picker + ' select[aria-label="장르"]', "878");
  await page.waitForSelector(movie);
  await tap(page, '[aria-label="영화 찾기"] button[aria-pressed="true"]');
  const filters = await page.$eval(picker, section =>
    [...section.querySelectorAll("input, select")].map(field => field.value));
  assert.deepEqual(filters, ["검사 영화", "2014", "878"], "Tapping the active search tab preserves filters");
  await tap(page, movie);
  await page.waitForSelector(posterButton);
  const rank = await page.$eval(posterButton, poster =>
    poster.closest("[data-tier-row]").querySelector("strong")?.textContent);
  assert.equal(rank, "미분류", "New movies do not inherit a deleted rank");
}

async function checkMoveDialog(page) {
  await tap(page, posterButton);
  await page.waitForSelector('[role="dialog"]', { visible: true });
  const before = await page.evaluate(() => scrollY);
  await page.touchscreen.touchStart(8, 680);
  await page.touchscreen.touchMove(8, 580);
  await page.touchscreen.touchMove(8, 460);
  await page.touchscreen.touchEnd();
  assert.equal(await page.evaluate(() => scrollY), before, "Swiping the backdrop leaves the board in place");
  await page.tap('[role="dialog"] button[aria-label="닫기"]');
  await page.waitForSelector('[role="dialog"]', { hidden: true });
}

async function centerPoster(page, selector) {
  return page.$eval(selector, poster => {
    poster.scrollIntoView({ block: "center", behavior: "instant" });
    const bounds = poster.getBoundingClientRect();
    return { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2, initialScroll: scrollY };
  });
}

async function checkEdgeDrop(page) {
  const { x, y, initialScroll } = await centerPoster(page, posterButton);
  await page.touchscreen.touchStart(x, y);
  await page.waitForSelector("[data-drop-active]");
  await page.touchscreen.touchMove(x, 30);
  await page.waitForFunction(start => scrollY < start - 100, {}, initialScroll);

  // Read the actual row on touchend, independent of frame rate and the animated preview.
  await page.evaluate(() => {
    document.addEventListener("touchend", event => {
      const touch = event.changedTouches[0];
      const row = document.elementsFromPoint(touch.clientX, touch.clientY).find(element => element.matches("[data-tier-row]"));
      const highlighted = document.querySelector("[data-drop-active]")?.dataset.tierRow;
      performance.mark("qa-tier-release", { detail: { row: row?.dataset.tierRow, highlighted } });
    }, { capture: true, once: true });
  });
  await page.touchscreen.touchEnd();
  const { row, highlighted } = await page.evaluate(() => performance.getEntriesByName("qa-tier-release")[0].detail);
  assert.ok(row, "The finger is over a rank when released");
  assert.equal(highlighted, row, "The highlighted rank follows the finger during automatic scrolling");
  await page.waitForSelector("[data-drop-active]", { hidden: true });
  assert.equal(await page.$eval(posterButton, poster => poster.closest("[data-tier-row]").dataset.tierRow), row);
}

async function checkLastPosterDrop(page) {
  const firstMovie = 'button[aria-label="검사 영화, 2014"]';
  await tap(page, firstMovie + '[aria-pressed="true"]');
  await tap(page, '::-p-aria([name="A"][role="button"])');
  await tap(page, firstMovie + '[aria-pressed="false"]');
  await tap(page, '::-p-aria([name="B"][role="button"])');
  await tap(page, 'button[aria-label="검사 영화 2, 2014"]');

  const movingPoster = 'button[aria-label="검사 영화 순서 또는 티어 이동"]';
  const secondPoster = 'button[aria-label="검사 영화 2 순서 또는 티어 이동"]';
  await page.waitForSelector(secondPoster);
  const readRank = selector => page.$eval(selector, poster =>
    poster.closest("[data-tier-row]").querySelector("textarea").value);
  assert.equal(await readRank(movingPoster), "A");
  assert.equal(await readRank(secondPoster), "B");
  const { x, y, initialScroll } = await centerPoster(page, movingPoster);
  const dropY = await page.$eval(secondPoster, poster => {
    const bounds = poster.getBoundingClientRect();
    return bounds.top + bounds.height * 0.8;
  });

  // 한 번에 B 하단으로 옮기고 손가락을 멈춘 상태에서 미리보기가 나타난 뒤 놓는다.
  await page.touchscreen.touchStart(x, y);
  await page.waitForSelector("[data-drop-active]");
  await page.touchscreen.touchMove(x, dropY);
  await page.waitForSelector('[data-drop-active] textarea[aria-label="B 등급 이름"]');
  assert.equal(await page.evaluate(() => scrollY), initialScroll);
  await page.touchscreen.touchEnd();
  await page.waitForSelector("[data-drop-active]", { hidden: true });
  assert.equal(await readRank(movingPoster), "B", "Emptying A must not shift B away from the drop point");
}

export async function checkTierMobile(page, base) {
  function interceptSearch(request) {
    const { pathname, searchParams } = new URL(request.url());
    if (pathname !== "/api/movies") return request.continue();
    const movie = {
      id: "157336", title: "검사 영화", originalTitle: "", genres: ["SF"], rating: null, poster: null,
      description: "", source: "tmdb", year: 2014,
    };
    const matching = searchParams.get("query") === movie.title && searchParams.get("year") === "2014"
      && searchParams.get("genreId") === "878";
    const data = matching ? [movie, { ...movie, id: "157337", title: "검사 영화 2" }] : [];
    return request.respond({ contentType: "application/json", body: JSON.stringify({
      data, pagination: { page: 1, totalPages: 1, totalResults: data.length },
    }) });
  }

  await page.setRequestInterception(true);
  page.on("request", interceptSearch);
  try {
    await page.goto(new URL("/app?collection=tier#collection", base).href, { waitUntil: "domcontentloaded" });
    await tap(page, "main button:has(strong)");
    await page.waitForSelector(rankButtons);
    await checkRankEditing(page);
    await addMovieFromSearch(page);
    await checkMoveDialog(page);
    await checkEdgeDrop(page);
    await checkLastPosterDrop(page);
  } finally {
    page.off("request", interceptSearch);
    await page.setRequestInterception(false);
  }
}

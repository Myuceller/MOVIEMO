import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

export async function checkMovieSearchRequests(page, base) {
  const requests = [];
  let respondToSecondPage;
  const searchInput = 'input[aria-label="영화 검색"]';
  const nextButton = 'nav[aria-label="영화 목록 페이지"] button:last-child';
  await page.setCacheEnabled(false);
  await page.setRequestInterception(true);
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.pathname !== "/api/movies") return request.continue();
    const query = url.searchParams.get("query");
    const pageNumber = Number(url.searchParams.get("page"));
    requests.push([query, pageNumber, url.searchParams.get("scope")]);
    const movie = {
      id: String(100 + requests.length),
      title: `${query ?? "인기"} ${pageNumber}`,
      originalTitle: "", genres: [], rating: null, poster: null,
      description: "", source: "tmdb", year: 2025,
    };
    const respond = () => request.respond({
      contentType: "application/json",
      body: JSON.stringify({
        data: [movie],
        pagination: { page: pageNumber, totalPages: 2, totalResults: 2 },
      }),
    });
    if (!query && pageNumber === 2) {
      respondToSecondPage = respond;
      return;
    }
    return respond();
  });

  function waitForMovie(title) {
    return page.waitForSelector(`section[aria-label="영화 목록"] button[title="${title}"]`);
  }

  async function openSecondPage(title) {
    await page.focus(nextButton);
    await page.keyboard.press("Enter");
    await waitForMovie(`${title} 2`);
    await page.focus(searchInput);
  }

  await page.goto(new URL("/app#discover", base).href, { waitUntil: "domcontentloaded" });
  await waitForMovie("인기 1");
  await page.focus(nextButton);
  await Promise.all([
    page.waitForRequest(request => {
      const url = new URL(request.url());
      return url.pathname === "/api/movies" && url.searchParams.get("page") === "2";
    }),
    page.keyboard.press("Enter"),
  ]);
  await page.focus(searchInput);
  await page.keyboard.sendCharacter("다");
  await page.keyboard.press("Backspace");
  await respondToSecondPage();
  await waitForMovie("인기 2");
  await page.keyboard.sendCharacter("다크");
  await page.keyboard.sendCharacter(" 나이트");
  await waitForMovie("다크 나이트 1");
  await openSecondPage("다크 나이트");

  await page.keyboard.sendCharacter(" ");
  await delay(400); // 검색어 확정 이후에도 공백만으로는 페이지가 초기화되지 않아야 한다.
  const secondPageAfterSpace = await page.$('section[aria-label="영화 목록"] button[title="다크 나이트 2"]');
  await page.$eval(searchInput, input => input.select());
  await page.keyboard.sendCharacter("기생충");
  await waitForMovie("기생충 1");
  await openSecondPage("기생충");
  await page.focus('button[aria-label="검색 지우기"]');
  await page.keyboard.press("Enter");
  await waitForMovie("인기 1");

  assert.deepEqual(requests, [
    [null, 1, "korea"],
    [null, 2, "korea"],
    ["다크 나이트", 1, null],
    ["다크 나이트", 2, null],
    ["기생충", 1, null],
    ["기생충", 2, null],
    [null, 1, "korea"],
  ], "Changing or clearing a search from page two loads only the requested first page");
  assert.ok(secondPageAfterSpace, "Trailing spaces keep the current page");
}

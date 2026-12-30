import assert from "node:assert/strict";
import english from "../../../packages/i18n/src/en.json" with { type: "json" };

const heading = "다음 장면을 골라볼까요?";
const search = "영화 검색";
const catalogMarkers = [english[heading], english["영화 기록 미리보기"], english["로그인 없이 어디까지 볼 수 있나요?"]];

function watchCatalog(page, errors) {
  const scripts = [];
  page.on("response", response => {
    if (response.request().resourceType() !== "script" || !response.ok()) return;
    if (new URL(response.url()).pathname.startsWith("/_next/static/")) scripts.push(response);
  });
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error" && /hydrat|Minified React error/i.test(message.text())) errors.push(message.text());
  });
  return async () => {
    const sources = await Promise.all(scripts.map(response => response.text()));
    const index = sources.findIndex(source => catalogMarkers.every(marker => source.includes(marker)));
    return scripts[index]?.url();
  };
}

async function checkLanguage(page, locale, expectedCookie) {
  const title = locale === "en" ? english[heading] : heading;
  const label = locale === "en" ? english[search] : search;
  await page.waitForSelector(`html[lang="${locale}"] main input[aria-label="${label}"]`, { visible: true });
  assert.ok(await page.$eval("#discover-title", (element, title) => element.innerText.startsWith(title), title));
  const cookies = await page.browserContext().cookies();
  assert.equal(cookies.find(cookie => cookie.name === "moviemo-language")?.value, expectedCookie);
}

async function checkEnglishRetry(page, catalogUrl) {
  let offline = true;
  await page.setCacheEnabled(false);
  await page.setRequestInterception(true);
  page.on("request", request => {
    if (offline && request.url() === catalogUrl) return request.abort("failed");
    return request.continue();
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.querySelector("main button")?.innerText === "Try again");
  offline = false;
  await page.locator("main button").click();
  await checkLanguage(page, "en");
}

export async function checkLanguageLoading(page, base) {
  const url = new URL("/app#discover", base).href;
  const errors = [];
  const findEnglishCatalog = watchCatalog(page, errors);
  await page.setExtraHTTPHeaders({ "Accept-Language": "en-US,en;q=0.9" });
  const response = await page.goto(url, { waitUntil: "domcontentloaded" });
  assert.match(await response.text(), /<html\b[^>]*\blang="en"/, "Server selects English before hydration");
  await checkLanguage(page, "en");
  const catalogUrl = await findEnglishCatalog();
  assert.ok(catalogUrl, "Direct English entry loads the translation catalog");
  await checkEnglishRetry(page, catalogUrl);

  // Visit in a separate context so the English visit cannot warm the HTTP cache.
  const context = await page.browser().createBrowserContext();
  const releaseScripts = Promise.withResolvers();
  try {
    const korean = await context.newPage();
    korean.setDefaultTimeout(page.getDefaultTimeout());
    await korean.setViewport(page.viewport());
    await korean.setExtraHTTPHeaders({ "Accept-Language": "ko-KR,ko;q=0.9" });
    const findCatalog = watchCatalog(korean, errors);
    await korean.goto(url, { waitUntil: "domcontentloaded" });
    await checkLanguage(korean, "ko");
    assert.equal(await findCatalog(), undefined, "Korean discovery skips the English translation catalog");

    // A failed switch must not persist English or replace the current screen.
    const toggle = korean.locator('footer button[lang="en"]');
    let offline = true;
    await korean.setRequestInterception(true);
    korean.on("request", async request => {
      if (request.url() === catalogUrl) {
        if (offline) return request.abort("failed");
        await releaseScripts.promise;
      }
      await request.continue();
    });
    await toggle.click();
    await korean.waitForSelector('footer button[lang="en"] [role="alert"]');
    await checkLanguage(korean, "ko");

    offline = false;
    await toggle.click();
    await korean.waitForSelector('footer button[lang="en"][aria-busy="true"]');
    await checkLanguage(korean, "ko");
    releaseScripts.resolve();
    await checkLanguage(korean, "en", "en");
    assert.ok(await findCatalog(), "Selecting English loads translations before switching language");
    await korean.locator('footer button[lang="ko"]').click();
    await checkLanguage(korean, "ko", "ko");
    assert.deepEqual(errors, [], "Both entries and language switches hydrate without errors");
  } finally {
    releaseScripts.resolve();
    await context.close();
  }
}

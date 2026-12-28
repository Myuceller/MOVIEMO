import assert from "node:assert/strict";
import { checkSegmentHighlight } from "./archive-layout.browser.mjs";

const movie = {
  id: "tmdb-157336", source: "tmdb", year: 2014, detailLoaded: true, genres: ["SF"],
  title: "긴제목" + "UnbrokenMovieName".repeat(5), originalTitle: "Original".repeat(12),
  poster: "/images/interstellar.jpg", description: "Synopsis".repeat(35),
};
const log = {
  id: "long-title", movieId: movie.id, rating: 4.5, watchedOn: "2026-12-20",
  createdAt: "2026-12-20T12:00:00Z", review: "", spoiler: false, themes: { ost: 4.5 },
};

export const controlArchive = { archive: { logs: [log], catalog: [movie], watchlist: [] }, revision: 1 };

async function checkBadge(page) {
  const badge = 'nav[aria-label="주 메뉴"] a[href="#friends"] > span[aria-hidden="true"]';
  await page.waitForSelector(badge, { visible: true });
  const { label, overlap } = await page.$eval(badge, element => {
    const count = element.getBoundingClientRect();
    const icon = element.parentElement.querySelector("svg").getBoundingClientRect();
    const overlap = icon.width > 0 && count.right > icon.left && count.left < icon.right
      && count.bottom > icon.top && count.top < icon.bottom;
    return { label: element.textContent, overlap };
  });
  assert.equal(label, "99+");
  assert.equal(overlap, false, "The capped request count must leave the friends icon visible");
}

async function checkRecordForm(page) {
  const saveButton = 'dialog[open] button[type="submit"]';
  await page.waitForSelector(saveButton, { visible: true });
  const controls = await page.$eval(saveButton, async save => {
    const dialog = save.closest("dialog");
    await document.fonts.ready;
    await Promise.all(dialog.getAnimations().map(animation => animation.finished));
    const close = dialog.querySelector('button[aria-label="닫기"]');
    const heading = dialog.querySelector("[data-modal-title]");
    const title = heading.getBoundingClientRect();
    const icon = close.getBoundingClientRect();
    const fields = save.form;
    const scrollArea = [...dialog.querySelectorAll("div")].find(element =>
      element.contains(fields) && getComputedStyle(element).overflowY === "auto"
    ) ?? dialog;
    return {
      closeFits: title.right <= icon.left && icon.right <= dialog.getBoundingClientRect().right
        && close.contains(document.elementFromPoint(icon.x + icon.width / 2, icon.y + icon.height / 2)),
      contentFits: scrollArea.scrollWidth <= scrollArea.clientWidth + 1,
      footerGap: save.getBoundingClientRect().top - scrollArea.getBoundingClientRect().bottom,
    };
  });
  assert.ok(controls.closeFits, "A long movie title must leave the close button clickable");
  assert.ok(controls.contentFits, "Long titles, synopsis and the theme rating controls must fit inside the dialog");
  assert.ok(controls.footerGap >= 0, "Save must stay below the scrollable fields");

  await page.click('dialog button[aria-label^="관람일"]');
  const choices = 'dialog [role="menuitem"]';
  await page.waitForSelector(choices, { visible: true });
  const reachable = await page.$$eval(choices, buttons => buttons.every(button => {
    const rect = button.getBoundingClientRect();
    return button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
  }));
  assert.ok(reachable, "All date choices should be reachable above the save action");
  await page.keyboard.press("Escape");
  await page.waitForSelector(choices, { hidden: true });
  const review = "한 줄 감상";
  await page.type('dialog textarea[aria-label="리뷰"]', review);
  const [request] = await Promise.all([
    page.waitForRequest(request => request.method() === "PUT" && new URL(request.url()).pathname === "/api/archive/log"),
    page.click(saveButton),
  ]);
  assert.equal(JSON.parse(request.postData()).log.review, review);
  await page.waitForSelector("dialog[open]", { hidden: true });
}

async function checkImageTabs(page, origin) {
  await page.goto(origin + "/app?month=2026-12#diary", { waitUntil: "domcontentloaded" });
  const exportButton = await page.waitForFunction(() =>
    [...document.querySelectorAll("main button")].find(button => button.textContent.includes("달력 이미지로 저장") && !button.disabled)
  );
  // The month ends behind the floating navigation on short screens. Scroll it into view first.
  await exportButton.evaluate(button => button.scrollIntoView({ block: "center", behavior: "instant" }));
  await exportButton.asElement().click();
  const selector = 'dialog[open] [aria-label="이미지 모양"] button';
  await page.waitForSelector(selector, { visible: true });
  await page.$eval("dialog[open]", async dialog => {
    await Promise.all(dialog.getAnimations().map(animation => animation.finished));
  });
  const tabs = await page.$$(selector);
  assert.equal(tabs.length, 3);
  for (const tab of tabs) {
    await tab.click();
    await page.waitForFunction(button => button.getAttribute("aria-pressed") === "true", {}, tab);
    await checkSegmentHighlight(page, "이미지 모양");
  }
}

export async function checkMemberControls(page, origin) {
  const viewport = page.viewport();
  try {
    await page.goto(origin + "/app#collection", { waitUntil: "domcontentloaded" });
    if (viewport.isMobile) {
      await page.waitForSelector('nav[data-ready] [aria-current="page"]');
      await page.setViewport({ ...viewport, width: 320 });
      const offset = await page.$eval("nav[data-ready]", async nav => {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const active = nav.querySelector('[aria-current="page"]').getBoundingClientRect();
        const marker = nav.querySelector(':scope > span').getBoundingClientRect();
        return Math.abs(active.left - marker.left);
      });
      assert.ok(offset <= 1, "Resizing must immediately realign the main menu highlight");
    }
    await checkBadge(page);
    await page.waitForSelector("main article button", { visible: true });
    await page.click("main article button");
    const edit = await page.waitForFunction(() =>
      [...document.querySelectorAll("dialog[open] button")].find(button => button.textContent === "수정하기" && !button.disabled)
    );
    await edit.evaluate(async button => {
      await Promise.all(button.closest("dialog").getAnimations().map(animation => animation.finished));
    });
    await edit.asElement().click();
    await checkRecordForm(page);
    await checkImageTabs(page, origin);
  } finally {
    if (viewport.isMobile) await page.setViewport(viewport);
  }
}

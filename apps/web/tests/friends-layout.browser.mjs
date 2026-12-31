import assert from "node:assert/strict";

const groupHash = "#friends/groups/00000000-0000-4000-8000-000000000001/polls";
const profileHash = "#friends/user/fixture-friend";

export async function checkGuestFriendsLayout(page, base) {
  const requests = [];
  function observeRequests(request) {
    const url = new URL(request.url());
    if (url.pathname === "/api/public/social") requests.push(url.pathname);
  }
  page.on("request", observeRequests);
  try {
    for (const hash of ["#friends", groupHash, profileHash]) {
      await page.goto(new URL("/app" + hash, base).href, { waitUntil: "domcontentloaded" });
      const expected = [
        hash === profileHash ? "/app" + profileHash : "/app#friends",
        hash === groupHash ? "/app" + groupHash : "/app#friends/groups",
      ];
      const section = 'main:not([aria-busy]) section[aria-labelledby="guest-friends-title"]';
      await page.waitForSelector(section, { visible: true });
      await page.waitForFunction((section, expected) => {
        const links = [...document.querySelectorAll(section + " a")];
        return links.length === 2 && links.every((link, index) => {
          const url = new URL(link.href);
          return url.pathname === "/login" && url.searchParams.get("next") === expected[index];
        });
      }, {}, section, expected);
      assert.equal(await page.$('main article, #public-records-title, a[href="/community"]'), null);
      const fits = await page.$eval(section, async container => {
        await document.fonts.ready;
        return container.scrollWidth <= container.clientWidth + 1 &&
          [...container.querySelectorAll("a")].every(link => {
            const rect = link.getBoundingClientRect();
            return rect.height >= 44 && link.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
          });
      });
      assert.ok(fits, "Both login links fit and respond to taps");
    }
    assert.deepEqual(requests, [], "Guest friends never requests other people's activity");
  } finally {
    page.off("request", observeRequests);
  }
}

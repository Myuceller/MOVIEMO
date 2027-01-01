// apps/web에서 로컬 인증 설정(127.0.0.1:4628)으로 4631 서버를 띄운 뒤
// node tests/account-settings.browser.mjs [quality-tools 경로]를 실행한다.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const origin = "http://127.0.0.1:4631";
const authOrigin = "http://127.0.0.1:4628";
const token = "local-settings-fixture-only";
const user = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "viewer@example.invalid",
  created_at: "2026-01-01T00:00:00Z",
  identities: [{ provider: "email" }],
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: {},
};
const blockedMember = { userId: "fixture-blocked", displayName: "차단한 영화 친구" };
const duplicateName = "중복관객";
const duplicateMessage = "이미 사용 중인 닉네임이에요.";
const nameInput = 'input[name="displayName"]';
const profileForm = `form:has(${nameInput})`;
const submitButton = `${profileForm} button[type="submit"]`;
const visibilityInput = 'input[name="collectionVisibility"]';
const profileSummary = 'section[aria-label="내 프로필"]';
const homeLogo = 'header a[aria-label="무비모 홈"][href="/"]';
const safetySection = '[aria-labelledby="safety-heading"]';

function createSettingsFixture() {
  const profile = {
    id: user.id, displayName: "주말 관객", avatarUrl: null,
    equippedTitle: "first-seat", collectionVisibility: "friends", shareRatings: true, shareReviews: true,
  };
  const patches = [];
  const unblocks = [];
  const unexpectedRequests = [];
  const resetEmails = [];
  const avatarRequests = [];
  const profileRetry = Promise.withResolvers();
  let profileReads = 0;
  let reportReads = 0;
  let blockReads = 0;
  const headers = { "cache-control": "no-store", "access-control-allow-origin": origin };

  async function intercept(request) {
    const url = new URL(request.url());
    const method = request.method();
    const authorization = request.headers().authorization;
    const json = (body, status = 200) => request.respond({
      status, headers, contentType: "application/json", body: JSON.stringify(body),
    });
    if (url.origin === authOrigin) {
      if (method === "OPTIONS") return request.respond({ status: 204, headers: {
        ...headers, "access-control-allow-methods": "GET, POST",
        "access-control-allow-headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version",
      } });
      if (url.pathname === "/auth/v1/user" && method === "GET" && authorization === "Bearer " + token) return json(user);
      if (url.pathname === "/auth/v1/recover" && method === "POST") {
        resetEmails.push(JSON.parse(request.postData()).email);
        return json({});
      }
    }
    if (url.origin !== origin) return request.abort("blockedbyclient");
    if (!url.pathname.startsWith("/api/")) {
      if (method !== "GET" || authorization) return request.abort("blockedbyclient");
      return request.continue();
    }
    // 로컬 서버에도 회원 API를 전송하지 않는다.
    const route = method + " " + url.pathname;
    if (authorization !== "Bearer " + token) {
      unexpectedRequests.push(route);
      return request.abort("blockedbyclient");
    }
    switch (route) {
      case "GET /api/social":
        if (url.searchParams.get("tab") === "summary") {
          return json({ incomingRequests: 0, incomingGroupInvitations: 0 });
        }
        return json({ users: [], records: [], page: 1, hasNext: false });
      case "GET /api/archive":
        return json({ archive: { logs: [], catalog: [], watchlist: [] }, revision: 1 });
      case "GET /api/profile":
        profileReads++;
        if (profileReads === 1) return json({}, 503);
        if (profileReads === 2) await profileRetry.promise;
        return json(profile);
      case "POST /api/profile/avatar":
      case "DELETE /api/profile/avatar":
        avatarRequests.push(method);
        profile.avatarUrl = method === "POST" ? "/images/perfect-days.jpg" : null;
        return json(profile);
      case "PATCH /api/social": {
        const changes = JSON.parse(request.postData());
        patches.push(changes);
        if (changes.displayName === duplicateName) {
          return json({ error: { code: "NICKNAME_TAKEN", message: duplicateMessage } }, 409);
        }
        const { expectedSharing, ...fields } = changes;
        if (expectedSharing) {
          for (const [field, value] of Object.entries(expectedSharing)) {
            assert.equal(profile[field], value);
          }
        }
        Object.assign(profile, fields);
        return json(profile);
      }
      case "GET /api/reports":
        reportReads++;
        if (reportReads > 1) return json({ reports: [] });
        return json({ error: { message: "신고 내역을 불러오지 못했어요." } }, 503);
      case "GET /api/blocks":
        blockReads++;
        return json({ blocks: unblocks.length ? [] : [blockedMember] });
      case "DELETE /api/blocks":
        unblocks.push(JSON.parse(request.postData()));
        return request.respond({ status: 204, headers });
      default:
        unexpectedRequests.push(route);
        return request.abort("blockedbyclient");
    }
  }
  return {
    intercept, profile, patches, unblocks, unexpectedRequests, avatarRequests, resetEmails,
    releaseProfile: profileRetry.resolve,
    get reportReads() { return reportReads; },
    get blockReads() { return blockReads; },
  };
}

async function clickButton(page, container, text) {
  const button = await page.waitForFunction((selector, label) =>
    [...document.querySelectorAll(selector)].find(element =>
      element.textContent.trim() === label && !element.disabled && element.getClientRects().length
    ), {}, container + " button", text);
  await button.asElement().click();
}

async function editNickname(page, name) {
  await page.$eval(nameInput, input => input.select());
  await page.keyboard.sendCharacter(name);
  await page.waitForFunction((selector, expected) => document.querySelector(selector).value === expected, {}, nameInput, name);
}

async function submitProfile(page) {
  await page.waitForSelector(submitButton + ":enabled", { visible: true });
  await page.click(submitButton);
}

async function waitForSavedProfile(page) {
  await page.waitForFunction(form => document.querySelector(form).innerText.includes("저장했어요."), {}, profileForm);
  await page.waitForSelector(nameInput + ":enabled", { visible: true });
}

async function checkProfileChanges(page, fixture) {
  await page.waitForSelector(`${visibilityInput}[value="friends"]:checked`);
  // 다른 탭에서 공개 범위를 바꾼 뒤 현재 탭에서는 닉네임만 저장한다.
  fixture.profile.collectionVisibility = "private";
  const savedName = "영화수첩";
  await editNickname(page, savedName);
  await submitProfile(page);
  await waitForSavedProfile(page);
  assert.deepEqual(fixture.patches, [{ displayName: savedName }]);
  assert.ok(await page.$(`${visibilityInput}[value="private"]:checked`));

  const reviews = 'input[name="shareReviews"]';
  const ratings = 'input[name="shareRatings"]';
  assert.ok(await page.$(reviews + ":disabled:not(:checked)"));
  await page.click(`label:has(${visibilityInput}[value="friends"])`);
  await page.click(reviews);
  assert.equal(fixture.patches.length, 1, "공개할 항목 선택 중에는 저장하지 않는다.");
  await submitProfile(page);
  await waitForSavedProfile(page);
  const ratingsOnly = {
    collectionVisibility: "friends", shareReviews: false,
    expectedSharing: { collectionVisibility: "private", shareRatings: true, shareReviews: true },
  };
  assert.deepEqual(fixture.patches[1], ratingsOnly);
  assert.ok(await page.$(ratings + ":checked"));
  assert.ok(await page.$(reviews + ":not(:checked)"));

  await page.click(ratings);
  await page.click(reviews);
  await submitProfile(page);
  await waitForSavedProfile(page);
  const reviewsOnly = {
    shareRatings: false, shareReviews: true,
    expectedSharing: { collectionVisibility: "friends", shareRatings: true, shareReviews: false },
  };
  assert.deepEqual(fixture.patches[2], reviewsOnly);

  await editNickname(page, duplicateName);
  await submitProfile(page);
  await page.waitForFunction((form, message) =>
    document.querySelector(form).innerText.includes(message), {}, profileForm, duplicateMessage);
  await editNickname(page, "새로입력");
  await page.waitForFunction((form, message) =>
    !document.querySelector(form).innerText.includes(message), {}, profileForm, duplicateMessage);
  await page.click(`label:has(${visibilityInput}[value="private"])`);
  await clickButton(page, profileForm, "취소");
  await page.waitForFunction((selector, expected) => document.querySelector(selector).value === expected, {}, nameInput, savedName);
  assert.ok(await page.$(`${visibilityInput}[value="friends"]:checked`));
  assert.deepEqual(fixture.patches, [
    { displayName: savedName }, ratingsOnly, reviewsOnly, { displayName: duplicateName },
  ]);
}

async function checkUnblockDuringReportsFailure(page, fixture) {
  await clickButton(page, safetySection, "차단한 회원과 내 신고 확인");
  await page.waitForFunction((section, name) => {
    const panel = document.querySelector(section);
    return panel.innerText.includes(name) && panel.querySelector('[role="alert"]');
  }, {}, safetySection, blockedMember.displayName);
  assert.ok(fixture.reportReads > 0);
  await clickButton(page, safetySection, "차단 해제");
  await page.waitForFunction((selector, name) =>
    !document.querySelector(selector).innerText.includes(name), {}, safetySection, blockedMember.displayName);
  assert.deepEqual(fixture.unblocks, [{ userId: blockedMember.userId }]);
  const blockReads = fixture.blockReads;
  await clickButton(page, safetySection, "다시 시도");
  await page.waitForFunction(selector =>
    document.querySelector(selector).innerText.includes("접수한 신고가 없어요."), {}, safetySection);
  assert.equal(fixture.blockReads, blockReads, "신고 내역만 다시 요청한다.");
  await clickButton(page, safetySection, "차단한 회원과 내 신고 확인");
}

async function checkAvatarChanges(page, fixture) {
  const input = await page.$(profileSummary + ' input[type="file"]');
  await editNickname(page, "입력 중인 이름");
  await page.click(`label:has(${visibilityInput}[value="public"])`);
  await page.click(`label:has(${visibilityInput}[value="friends"])`);
  fixture.profile.collectionVisibility = "private";

  await input.uploadFile(resolve("public/images/perfect-days.jpg"));
  await page.waitForSelector(profileSummary + ' p[role="status"]', { visible: true });
  assert.equal(await page.$eval(nameInput, node => node.value), "입력 중인 이름");
  assert.ok(await page.$(`${visibilityInput}[value="private"]:checked`));

  await input.evaluate(element => {
    const files = new DataTransfer();
    files.items.add(new File([new Uint8Array(3 * 1024 * 1024 + 1)], "large.png", { type: "image/png" }));
    element.files = files.files;
    element.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.waitForSelector(profileSummary + ' [role="alert"]', { visible: true });
  assert.equal(await page.$(profileSummary + ' p[role="status"]'), null);
  page.once("dialog", dialog => dialog.dismiss());
  await clickButton(page, profileSummary, "사진 삭제");
  assert.deepEqual(fixture.avatarRequests, ["POST"]);
  page.once("dialog", dialog => dialog.accept());
  await clickButton(page, profileSummary, "사진 삭제");
  await page.waitForSelector(profileSummary + ' p[role="status"]', { visible: true });
  assert.deepEqual(fixture.avatarRequests, ["POST", "DELETE"]);
  await clickButton(page, profileForm, "취소");
}

async function checkPasswordReset(page, fixture) {
  await clickButton(page, "main", "비밀번호 재설정");
  assert.deepEqual(fixture.resetEmails, []);
  await clickButton(page, "#password-reset", "재설정 메일 보내기");
  await page.waitForSelector('#password-reset [role="status"]', { visible: true });
  await clickButton(page, "main", "비밀번호 재설정");
  await clickButton(page, "main", "비밀번호 재설정");
  assert.ok(await page.$("#password-reset button:disabled"));
  assert.deepEqual(fixture.resetEmails, [user.email]);
}

async function checkAppearance(page) {
  // checked 프로퍼티는 DOM 속성 변경 없이도 갱신된다. 백그라운드 탭도 실제 선택값을 확인한다.
  function waitForAppearance(mode, storedMode) {
    return page.waitForFunction((expected, stored) =>
      document.querySelector("[data-appearance-picker] input:checked")?.value === expected &&
      document.documentElement.dataset.theme === expected &&
      localStorage.getItem("moviemo:appearance:v1") === stored, { polling: 50 }, mode, storedMode);
  }

  for (const mode of ["light", "dark", "system"]) {
    await page.click(`[data-appearance-picker] label:has(input[value="${mode}"])`);
    await waitForAppearance(mode, mode);
  }

  // 같은 출처의 다른 탭에서 바꾼 설정도 새로고침 없이 반영한다.
  const otherTab = await page.browserContext().newPage();
  try {
    await otherTab.goto(origin + "/icon.svg");
    await otherTab.evaluate(() => localStorage.setItem("moviemo:appearance:v1", "dark"));
    await waitForAppearance("dark", "dark");
    await otherTab.evaluate(() => localStorage.removeItem("moviemo:appearance:v1"));
    await waitForAppearance("system", null);
  } finally {
    await otherTab.close();
  }
}

async function checkAccountNavigation(page) {
  await page.goto(origin + "/app#friends", { waitUntil: "domcontentloaded" });
  const settingsLink = 'a[aria-label="프로필 설정"]';
  await page.waitForSelector(settingsLink, { visible: true });
  await page.waitForSelector('main form[role="search"]', { visible: true });
  assert.doesNotMatch(await page.$eval("main", main => main.innerText), /내 기록 공개|공개 범위/);
  await page.click(settingsLink);
  await page.waitForSelector(nameInput, { visible: true });
  const sharing = 'fieldset[aria-describedby="visibility-help"]';
  assert.equal(await page.$eval(sharing + " legend", legend => legend.innerText), "내 기록 공개 범위");
  const audiences = await page.$$eval(visibilityInput, inputs => inputs.map(input => input.value));
  assert.deepEqual(audiences, ["private", "friends", "public"]);
  assert.ok(await page.$(sharing + ' input[name="shareRatings"]'));
  assert.ok(await page.$(sharing + ' input[name="shareReviews"]'));
  await page.waitForSelector(homeLogo, { visible: true });

  await page.click('a[href="/account/delete"]');
  const returnToSettings = 'header a[aria-label="계정 설정으로 돌아가기"]';
  await page.waitForSelector(returnToSettings, { visible: true });
  await page.waitForSelector(homeLogo, { visible: true });
  await page.click(returnToSettings);
  await page.waitForSelector(nameInput, { visible: true });
  await page.click('header a[aria-label="무비모로 돌아가기"]');
  await page.waitForSelector(settingsLink, { visible: true });
  assert.equal(page.url(), origin + "/app#friends");
}

async function checkWidth(page, width) {
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
  }));
  assert.equal(dimensions.viewport, width);
  assert.ok(dimensions.content <= width, `${width}px 화면에서 본문 너비가 ${dimensions.content}px입니다.`);
}

async function readProfileLayout(page) {
  const selectors = {
    avatar: `${profileSummary} [data-size="preview"]`,
    photoButton: `${profileSummary} button:first-of-type`,
    heading: "#account-heading",
    nickname: 'input[autocomplete="nickname"]',
    visibility: 'fieldset[aria-describedby="visibility-help"]',
    description: "#visibility-help",
    save: 'form:has(input[autocomplete="nickname"]) button[type="submit"]',
    appearance: "#appearance-heading",
  };
  return page.evaluate(async selectors => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const layout = {};
    for (const [name, selector] of Object.entries(selectors)) {
      const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect();
      layout[name] = { x, y, width, height };
    }
    return layout;
  }, selectors);
}

async function checkProfileRetryLayout(page, fixture) {
  await clickButton(page, profileSummary, "다시 시도");
  let loading;
  try {
    await page.waitForSelector(`${profileSummary}[aria-busy="true"] [role="status"]`, { visible: true });
    assert.ok(await page.$('input[autocomplete="nickname"]:disabled'));
    assert.equal(await page.$(visibilityInput + ":checked"), null);
    assert.equal(await page.$(visibilityInput + ":enabled"), null);
    loading = await readProfileLayout(page);
  } finally {
    fixture.releaseProfile();
  }
  await page.waitForSelector(nameInput + ":enabled", { visible: true });
  await page.waitForSelector(`${profileSummary} [role="img"]`, { visible: true });
  const ready = await readProfileLayout(page);
  for (const [name, before] of Object.entries(loading)) {
    for (const [dimension, value] of Object.entries(before)) {
      const after = ready[name][dimension];
      assert.ok(Math.abs(after - value) <= 1, `${name} ${dimension}이 ${value}px에서 ${after}px로 바뀌었어요.`);
    }
  }
}

async function checkAccountSettings(page, width) {
  const fixture = createSettingsFixture();
  const errors = [];
  page.setDefaultTimeout(15_000);
  await page.setViewport({ width, height: 850, isMobile: width < 500, hasTouch: width < 500 });
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", fixture.intercept);
  await page.evaluateOnNewDocument(({ origin, token, user }) => {
    if (location.origin !== origin || window !== window.top) return;
    localStorage.setItem("sb-127-auth-token", JSON.stringify({
      access_token: token, refresh_token: "unused", token_type: "bearer",
      expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600, user,
    }));
  }, { origin, token, user });
  await page.goto(origin + "/settings", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(profileSummary + ' [role="alert"]', { visible: true });
  assert.match(await page.$eval(profileSummary, node => node.innerText), /불러오지 못했어요/);
  await checkProfileRetryLayout(page, fixture);
  await checkWidth(page, width);
  await checkProfileChanges(page, fixture);
  await checkAvatarChanges(page, fixture);
  await checkUnblockDuringReportsFailure(page, fixture);
  await checkPasswordReset(page, fixture);
  await checkAppearance(page);
  await checkWidth(page, width);
  assert.equal(fixture.patches.length, 4, "취소와 화면 설정 변경은 프로필을 저장하지 않는다.");
  await checkAccountNavigation(page);
  assert.deepEqual(fixture.unexpectedRequests, []);
  assert.deepEqual(errors, []);
}

const requireTools = createRequire(resolve(process.argv[2] || "../../.local/quality-tools", "package.json"));
const requireLighthouse = createRequire(requireTools.resolve("lighthouse/package.json"));
const { default: puppeteer } = await import(pathToFileURL(requireLighthouse.resolve("puppeteer-core")));
const { getChromePath } = await import(pathToFileURL(requireLighthouse.resolve("chrome-launcher")));
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || getChromePath(), headless: true,
  args: ["--disable-background-networking", "--disable-component-update", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
});
try {
  for (const width of [1280, 390]) {
    const context = await browser.createBrowserContext();
    try {
      await checkAccountSettings(await context.newPage(), width);
      console.log("PASS", width, "계정 설정");
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}

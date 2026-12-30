import assert from "node:assert/strict";

const origin = "http://127.0.0.1:4631";
const tokenEndpoint = "http://127.0.0.1:4628/auth/v1/token?grant_type=password";
const refreshEndpoint = "http://127.0.0.1:4628/auth/v1/token?grant_type=refresh_token";
const newUser = {
  id: "00000000-0000-4000-8000-000000000002",
  email: "signup@example.invalid",
  created_at: "2026-12-23T00:00:00Z",
  app_metadata: {},
  user_metadata: {},
};

async function openGuestTab(context, viewport, view, readySelector, intercept) {
  const page = await context.newPage();
  await page.setViewport(viewport);
  await page.setBypassServiceWorker(true);
  await page.setCacheEnabled(false);
  await page.setRequestInterception(true);
  page.on("request", intercept);

  const scripts = [];
  page.on("response", response => {
    if (response.request().resourceType() === "script" && response.url().startsWith(origin + "/_next/static/")) {
      scripts.push(response);
    }
  });
  // Compare both sides of the login action so changed SDK internals cannot give a false pass.
  async function hasAuthSdk() {
    const sources = await Promise.all(scripts.map(response => response.text()));
    return sources.some(source => source.includes("/token?grant_type=password"));
  }

  await page.goto(origin + "/app#" + view, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(readySelector, { visible: true });
  await page.waitForNetworkIdle();
  assert.equal(await hasAuthSdk(), false, "Guest " + view + " loaded the auth SDK before login");
  return { page, hasAuthSdk };
}

export async function checkDeferredWorkspaceAuth(browser, base, viewport) {
  assert.equal(new URL(base).href, origin + "/");
  const context = await browser.createBrowserContext();
  const privateRequests = [];
  let loadingGuestDiscovery = false;
  let refreshCount = 0;
  let signInCount = 0;

  function intercept(request) {
    const url = new URL(request.url());
    const method = request.method();
    const json = body => request.respond({
      contentType: "application/json",
      headers: { "access-control-allow-origin": origin, "cache-control": "no-store" },
      body: JSON.stringify(body),
    });
    if (url.href === tokenEndpoint || url.href === refreshEndpoint) {
      if (method === "OPTIONS") return request.respond({ status: 204, headers: {
        "access-control-allow-origin": origin,
        "access-control-allow-methods": "POST",
        "access-control-allow-headers": "authorization, apikey, x-client-info, x-supabase-api-version, content-type",
      } });
      if (method === "POST" && url.href === refreshEndpoint) {
        refreshCount += 1;
        // 갱신 중 개인 기록을 조회하지 않는지 검사한 뒤 직접 응답한다.
        return;
      }
      if (method === "POST") {
        signInCount += 1;
        return json({
          access_token: "fixture-only", refresh_token: "unused", token_type: "bearer",
          expires_in: 3600, user: newUser,
        });
      }
    }
    if (url.origin !== origin) return request.abort("blockedbyclient");
    if (url.pathname === "/api/public/social" && method === "GET") {
      return json({ profiles: [], records: [], page: 1, hasNext: false, nextCursor: null });
    }
    if (url.pathname === "/api/movies" && method === "GET" && !request.headers().authorization) {
      return json({ data: [], pagination: { page: 1, totalPages: 1, totalResults: 0 } });
    }
    // 작은 화면에서는 첫 방문에도 공개 리스트가 보인다. 세션 갱신 중에는 이 예외를 적용하지 않는다.
    if (loadingGuestDiscovery && url.href === origin + "/api/list-discovery?view=preview" && method === "GET"
      && !request.headers().authorization && !request.headers().cookie) {
      return json({ lists: [] });
    }
    if (url.pathname.startsWith("/api/")) privateRequests.push(url.pathname);
    if (method === "GET" && !request.headers().authorization && !request.headers().cookie &&
      (url.pathname === "/app" || /^\/(?:_next\/static|fonts|images)\//.test(url.pathname))) {
      return request.continue();
    }
    return request.abort("blockedbyclient");
  }

  try {
    const friends = await openGuestTab(context, viewport, "friends", ".public-community > p", intercept);
    const prompt = 'main header + button[type="button"]';
    const themes = await openGuestTab(context, viewport, "themes", prompt, intercept);
    const { page } = themes;
    await page.click(prompt);
    await page.waitForSelector('dialog[open] input[name="email"]', { visible: true });
    await page.type('dialog[open] input[name="email"]', newUser.email);
    await page.type('dialog[open] input[name="password"]', "local-fixture-only");
    await page.keyboard.press("Enter");

    // The modal signs in locally. The already-open friends tab receives the storage change.
    for (const tab of [themes, friends]) {
      await tab.page.bringToFront();
      await tab.page.waitForSelector('main input[name="termsAccepted"]', { visible: true });
      assert.equal(await tab.hasAuthSdk(), true, "The signup check should load the auth SDK");
      assert.equal(await tab.page.$$eval("main input[required]:not(:checked)", inputs => inputs.length), 3);
      assert.equal(await tab.page.$('nav[aria-label="주 메뉴"]'), null);
    }
    // 저장된 세션이 있어도 가입 동의 전에는 회원 전용 조회를 시작하지 않는다.
    const restored = await context.newPage();
    await restored.setViewport(viewport);
    await restored.setCacheEnabled(false);
    await restored.setRequestInterception(true);
    restored.on("request", intercept);
    await restored.goto(origin + "/app#discover", { waitUntil: "domcontentloaded" });
    await restored.waitForSelector('main input[name="termsAccepted"]', { visible: true });
    assert.equal(await restored.$('nav[aria-label="주 메뉴"]'), null);
    assert.equal(signInCount, 1);
    assert.deepEqual(privateRequests, [], "No member API should run before signup consent");
  } finally {
    await context.close();
  }

  // 기존 탭의 로그인 상태와 분리해 비회원 진입과 만료된 세션 복원을 차례로 검사한다.
  const discovery = await browser.createBrowserContext();
  try {
    loadingGuestDiscovery = true;
    const { page } = await openGuestTab(discovery, viewport, "discover", 'input[aria-label="영화 검색"]', intercept);
    loadingGuestDiscovery = false;
    assert.deepEqual(privateRequests, [], "Only public requests are allowed on the guest page");
    await page.evaluate(user => {
      localStorage.setItem("sb-127-auth-token", JSON.stringify({
        access_token: "expired-fixture", refresh_token: "refresh-fixture", token_type: "bearer", user,
        expires_at: Math.floor(Date.now() / 1000) - 60,
      }));
    }, newUser);
    const [refreshRequest] = await Promise.all([
      page.waitForRequest(request => request.url() === refreshEndpoint && request.method() === "POST"),
      page.reload({ waitUntil: "domcontentloaded" }),
    ]);
    assert.equal(JSON.parse(refreshRequest.postData()).refresh_token, "refresh-fixture");
    // 갱신 요청만 남을 때까지 기다려 본문 코드가 먼저 도착한 경우도 확인한다.
    await page.waitForNetworkIdle({ concurrency: 1 });
    assert.ok(await page.$('main[aria-busy="true"]'));
    assert.deepEqual(privateRequests, [], "No member API should run during session refresh");
    await refreshRequest.respond({
      contentType: "application/json",
      headers: { "access-control-allow-origin": origin, "cache-control": "no-store" },
      body: JSON.stringify({
        access_token: "refreshed-fixture", refresh_token: "rotated-fixture", token_type: "bearer",
        expires_in: 3600, user: newUser,
      }),
    });
    await page.waitForSelector('main input[name="termsAccepted"]', { visible: true });
    assert.equal(refreshCount, 1);
    assert.deepEqual(privateRequests, [], "Session refresh must not bypass signup consent");
  } finally {
    await discovery.close();
  }
}

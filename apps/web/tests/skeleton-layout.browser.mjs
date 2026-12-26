import assert from "node:assert/strict";
import { checkMemberControls, controlArchive } from "./control-layout.browser.mjs";

const origin = "http://127.0.0.1:4631";
const authOrigin = "http://127.0.0.1:4628";
const token = "skeleton-layout-fixture-only";
const user = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "viewer@example.invalid",
  created_at: "2026-01-01T00:00:00Z",
  app_metadata: {},
  user_metadata: {},
};
const friends = Array.from({ length: 4 }, (_, index) => ({
  id: `friend-${index}`, displayName: `영화 친구 ${index + 1}`, avatarUrl: null,
  canViewCollection: true, friendship: "friends", ratedCount: 12, reviewCount: 1, friendCount: 2,
}));
const group = {
  id: "00000000-0000-4000-8000-000000000009", name: "금요일 영화관", ownerId: user.id,
  memberCount: 2, hasPhoto: false, hasPersonalPhoto: false,
};
const groupWithoutCandidates = { ...group, id: "00000000-0000-4000-8000-000000000010" };
const members = [
  { id: user.id, name: "테스트 관객", avatarUrl: null },
  { id: friends[0].id, name: friends[0].displayName, avatarUrl: null },
];
const movie = { id: "157336", title: "인터스텔라", year: 2014, genres: [], poster: "/images/interstellar.jpg" };
const share = {
  authorId: user.id, authorName: members[0].name, createdAt: "2026-12-22T12:00:00Z",
  movie, note: "", watchers: [], listId: null, listPosters: [],
};
const detail = {
  group, members, pendingInvites: [],
  shares: [
    { ...share, id: "pick", movieCategory: "recommendation" },
    { ...share, id: "watched", movieCategory: "watched", watchers: members },
    { ...share, id: "list", movie: null, movieCategory: null, listId: "list", listTitle: "같이 볼 영화",
      listItemCount: 1, listPosters: [movie.poster] },
  ],
  polls: [{
    id: "poll", title: "오늘의 영화", allowsMultiple: false, isAnonymous: false, closesAt: null,
    isClosed: false, watchedAt: null, canManage: true, voterCount: 0, decidedCandidateId: null,
    candidates: [1, 2, 3].map(id => ({ id: String(id), movie, isMyVote: false, voteCount: 0 })),
  }],
};

function interceptRequests(waitForData, getIncomingCount) {
  return async request => {
    const url = new URL(request.url());
    const path = url.pathname;
    const { authorization, cookie } = request.headers();
    const reject = () => request.abort("blockedbyclient");
    const headers = { "access-control-allow-origin": origin, "cache-control": "no-store" };
    const json = body => request.respond({ headers, contentType: "application/json", body: JSON.stringify(body) });
    if (cookie || (authorization && authorization !== "Bearer " + token)) return reject();
    if (url.origin === authOrigin && path === "/auth/v1/user") {
      if (request.method() === "OPTIONS") return request.respond({ status: 204, headers: {
        ...headers, "access-control-allow-methods": "GET",
        "access-control-allow-headers": "authorization, apikey, x-client-info, x-supabase-api-version",
      } });
      if (request.method() === "GET" && authorization) return json(user);
    }
    if (url.origin !== origin) return reject();
    if (path === "/api/archive/log" && authorization && request.method() === "PUT") {
      return json({ ...JSON.parse(request.postData()), revision: 2 });
    }
    if (request.method() !== "GET") return reject();
    if (!path.startsWith("/api/")) {
      if (authorization) return reject();
      if (path === "/app" || /^\/(?:_next\/static|fonts|images)\//.test(path)) return request.continue();
      return request.respond({ status: 204 });
    }
    if (path === "/api/movies") {
      await waitForData();
      const data = friends.map(({ id }) => ({ ...movie, id }));
      return json({ data, pagination: { page: 1, totalPages: 1, totalResults: data.length } });
    }
    if (path.endsWith("/watch-providers")) return json({ subscriptions: [], rentals: [], purchases: [], free: [], withAds: [] });
    if (!authorization) return reject();
    if (path === "/api/lists" && url.searchParams.get("view") === "choices") {
      await waitForData();
      return json([1, 2, 3].map(id => ({ id: String(id), title: `리스트 ${id}`, itemCount: 2 })));
    }
    if (path === "/api/archive") return json(controlArchive);
    if (path === "/api/profile") return json({ id: user.id, displayName: members[0].name, avatarUrl: null });
    if (path === "/api/social") {
      if (url.searchParams.get("profile") === friends[0].id) {
        await waitForData();
        return json({ profile: friends[0], page: 1, hasNext: false, records: [{
          id: "log", userId: friends[0].id, movie, review: "나의 영화 감상", rating: 4, spoiler: false,
          createdAt: share.createdAt, displayName: friends[0].displayName, avatarUrl: null,
        }] });
      }
      const tab = url.searchParams.get("tab");
      if (tab === "summary") return json({ incomingRequests: getIncomingCount(), incomingGroupInvitations: 0 });
      if (tab === "friends") await waitForData();
      return json({ users: tab === "friends" ? friends : [], records: [], page: 1, hasNext: false });
    }
    if (path === "/api/groups") {
      await waitForData();
      if (url.searchParams.get("id") === groupWithoutCandidates.id) {
        return json({ ...detail, group: groupWithoutCandidates, polls: [{ ...detail.polls[0], candidates: [] }] });
      }
      return json(url.searchParams.has("id") ? detail : { groups: [group], invitations: [] });
    }
    return reject();
  };
}

const groupTabs = 'main [aria-label="그룹 화면 메뉴"]';
const firstGroupItem = groupTabs + " + div > :nth-child(2)";
const views = [
  {
    hash: "friends", status: "친구 정보를 불러오는 중",
    controls: ['main [aria-label="친구와 그룹 메뉴"]', 'main input[aria-label="공개 닉네임 검색"]'],
    pending: "[inert] > div > div", ready: "main article", count: 4,
  },
  {
    hash: "friends/groups", status: "그룹을 불러오는 중",
    controls: ['main [aria-label="친구와 그룹 메뉴"]', 'main [aria-label="내 그룹"] > div:first-child'],
    pending: "[inert] > div", ready: 'main [aria-label="내 그룹"] > button', count: 1,
  },
  {
    hash: `friends/groups/${groupWithoutCandidates.id}/polls`, status: "그룹을 불러오는 중",
    controls: [groupTabs, firstGroupItem + " > :last-child"],
    items: firstGroupItem, count: 1,
  },
  ...["polls", "recommendation", "watched", "lists"].map(section => ({
    hash: `friends/groups/${group.id}/${section}`, status: "그룹을 불러오는 중",
    controls: ["main h1", groupTabs, groupTabs + ' [aria-pressed="true"]'],
    items: firstGroupItem + (section === "recommendation" ? " > :first-child" : ""), count: 1,
  })),
];

const groupAction = groupTabs + " + div > div:first-child > button";
const linkedViews = {
  friends: {
    trigger: "main article button:first-child", status: "프로필을 불러오는 중",
    controls: ['main header [data-size="large"]', "main header + dl"],
    pending: "header + dl + div + div > span", ready: 'main section[aria-label="기록"] button:has(img)', count: 1,
    hash: "friends/user/" + friends[0].id,
  },
  groups: {
    trigger: 'main [aria-label="내 그룹"] > div:first-child > button', status: "친구 목록을 불러오는 중",
    controls: ["dialog[open] form input[type=text], dialog[open] form input:not([type])"],
    pending: "[inert] > div", ready: "dialog[open] form > button[aria-pressed]", count: 4,
  },
  recommendation: {
    trigger: groupAction, status: "영화를 검색하는 중", query: "영화",
    controls: ['dialog[open] input[placeholder="영화 제목 검색"]'],
    pending: "[inert] > div > div", ready: "dialog[open] button:has(img)", count: 4,
  },
  lists: {
    trigger: groupAction, status: "리스트를 불러오는 중",
    controls: ["dialog[open] p"], pending: "[inert] > div > button", ready: "dialog[open] button[aria-pressed]", count: 3,
  },
};

async function measure(page, view, loading) {
  return page.evaluate(async ({ status, items, pending, ready, controls, count }, loading) => {
    await document.fonts.ready;
    const dialog = document.querySelector("dialog[open]");
    if (dialog) await Promise.all(dialog.getAnimations().map(animation => animation.finished));
    await new Promise(resolve => requestAnimationFrame(resolve));
    const region = document.querySelector(`[role="status"][aria-label="${status}"]`);
    if (loading && !region?.querySelector('[inert][aria-hidden="true"]')) {
      throw new Error("Loading placeholders must be inert and hidden from assistive technology");
    }
    const rows = items ? document.querySelectorAll(items)
      : loading ? region.querySelectorAll(pending) : document.querySelectorAll(ready);
    if (rows.length < count) throw new Error(`Expected ${count} items, got ${rows.length}`);
    const elements = controls.map(selector => document.querySelector(selector));
    return [...elements, ...Array.from(rows).slice(0, count)].map(element => {
      const { left, top, width, height } = element.getBoundingClientRect();
      return { left, top: top + scrollY, width, height };
    });
  }, view, loading);
}

async function compareAfterLoading(page, view, gate) {
  const status = `[role="status"][aria-label="${view.status}"]`;
  await page.waitForSelector(status, { visible: true });
  // Lazy modules may first show the same skeleton without the active controls.
  for (const selector of view.controls) await page.waitForSelector(selector, { visible: true });
  const before = await measure(page, view, true);
  gate.resolve();
  await page.waitForSelector(status, { hidden: true });
  await page.waitForSelector(view.items || view.ready, { visible: true });
  const after = await measure(page, view, false);
  let largestShift = 0;
  before.forEach((element, index) => {
    for (const key of Object.keys(element)) {
      const difference = Math.abs(after[index][key] - element[key]);
      const label = view.controls[index] || `item ${index - view.controls.length + 1}`;
      assert.ok(difference <= 1, `${view.hash} ${label} ${key}: ${element[key]} → ${after[index][key]}`);
      largestShift = Math.max(largestShift, difference);
    }
  });
  return largestShift;
}

// The caller supplies a clean, isolated Puppeteer page on the local fixture build.
export async function checkSocialSkeletonLayout(page, base) {
  assert.equal(new URL(base).href, origin + "/");
  assert.equal(page.url(), "about:blank");
  assert.notEqual(page.browserContext(), page.browser().defaultBrowserContext());
  assert.equal((await page.browserContext().pages()).length, 1);

  let gate;
  let incomingCount = 0;
  const intercept = interceptRequests(() => gate.promise, () => incomingCount);
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  page.on("request", intercept);
  const script = await page.evaluateOnNewDocument(({ origin, token, user }) => {
    if (location.origin !== origin || window !== window.top || localStorage.length) return;
    localStorage.setItem("sb-127-auth-token", JSON.stringify({
      access_token: token, refresh_token: "unused", token_type: "bearer", user,
      expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600,
    }));
  }, { origin, token, user });
  const shifts = {};
  try {
    for (const view of views) {
      gate = Promise.withResolvers();
      await page.goto(origin + "/app#" + view.hash, { waitUntil: "domcontentloaded" });
      await page.waitForSelector('main [aria-label="친구들의 장면"], main [aria-label="내 그룹"]', { visible: true });
      shifts[view.hash] = await compareAfterLoading(page, view, gate);
      const linkedView = linkedViews[view.hash.split("/").at(-1)];
      if (linkedView) {
        gate = Promise.withResolvers();
        await page.click(linkedView.trigger);
        if (linkedView.query) {
          const [input] = linkedView.controls;
          await page.waitForSelector(input, { visible: true });
          await page.type(input, linkedView.query);
        }
        const hash = linkedView.hash ?? view.hash + "/dialog";
        shifts[hash] = await compareAfterLoading(page, { ...linkedView, hash }, gate);
        if (linkedView.hash) assert.equal(new URL(page.url()).hash, "#" + linkedView.hash);
      }
      // Force another data load even when only the hash changes between group tabs.
      await page.goto("about:blank");
    }
    incomingCount = 120;
    await checkMemberControls(page, origin);
    return shifts;
  } finally {
    gate?.resolve();
    await page.removeScriptToEvaluateOnNewDocument(script.identifier);
    await page.goto("about:blank");
    page.off("request", intercept);
    await page.setRequestInterception(false);
  }
}

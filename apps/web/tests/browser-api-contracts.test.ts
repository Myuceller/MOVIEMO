import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import {
  achievements,
  achievementCatalogVersion,
  type AchievementCollection,
} from "../src/lib/achievements";
import {
  validateAchievementCollection,
  withAchievementDeadline,
} from "../src/lib/achievement-request";

type ProfileApi = typeof import("../src/lib/api/profile");
type GroupApi = typeof import("../src/lib/api/groups");
type AchievementApi = typeof import("../src/lib/api/achievements");

// Run the real browser API module with only authentication and HTTP replaced.
// The main test command uses react-server, where importing client-only is prohibited.
function loadBrowserApiWithMocks<T>(
  name: "profile" | "groups" | "achievements",
  options: { sessionUserId?: string | null; response?: Response } = {},
) {
  const requests: { url: string; options: RequestInit }[] = [];
  const rememberedCollections: AchievementCollection[] = [];
  const sessionUserId =
    options.sessionUserId === undefined ? "current-user" : options.sessionUserId;
  const dependencies: Record<string, unknown> = {
    "@/lib/supabase/client": {
      getSupabaseClient: () => ({
        auth: {
          getSession: async () => ({
            error: null,
            data: {
              session: sessionUserId
                ? { user: { id: sessionUserId }, access_token: "test-token" }
                : null,
            },
          }),
        },
      }),
    },
    "@/lib/achievement-cache": {
      rememberAchievements: (_userId: string, collection: AchievementCollection) => {
        rememberedCollections.push(collection);
      },
    },
    "@/lib/achievement-request": { validateAchievementCollection, withAchievementDeadline },
  };
  const moduleExports = {};
  const filename = new URL(`../src/lib/api/${name}.ts`, import.meta.url);
  const compiled = ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  runInNewContext(
    compiled.outputText,
    {
      exports: moduleExports,
      require: (specifier: string) => {
        assert.ok(specifier in dependencies, `Unexpected runtime dependency: ${specifier}`);
        return dependencies[specifier];
      },
      FormData,
      fetch: async (url: string, requestOptions: RequestInit) => {
        requests.push({ url, options: requestOptions });
        return (options.response ?? Response.json({ id: "profile-result" })).clone();
      },
    },
    { filename: filename.pathname },
  );
  return { api: moduleExports as T, requests, rememberedCollections };
}

test("profile read, avatar upload, and avatar deletion preserve distinct HTTP operations", async () => {
  const { api, requests } = loadBrowserApiWithMocks<ProfileApi>("profile");
  const signal = new AbortController().signal;
  const photo = new File(["photo-bytes"], "avatar.png", { type: "image/png" });
  await api.fetchOwnProfile("current-user", signal);
  await api.uploadProfileAvatar("current-user", signal, photo);
  await api.deleteProfileAvatar("current-user", signal);

  assert.deepEqual(
    requests.map((request) => [request.url, request.options.method]),
    [
      ["/api/profile", "GET"],
      ["/api/profile/avatar", "POST"],
      ["/api/profile/avatar", "DELETE"],
    ],
  );
  assert.equal(requests[0].options.body, undefined);
  assert.equal(requests[2].options.body, undefined);
  const uploadedFile = (requests[1].options.body as FormData).get("file") as File;
  assert.equal(uploadedFile.name, "avatar.png");
  assert.equal(await uploadedFile.text(), "photo-bytes");
  for (const request of requests) {
    assert.equal(request.options.signal, signal);
    assert.equal(request.options.cache, "no-store");
    const headers = new Headers(request.options.headers);
    assert.equal(headers.get("Authorization"), "Bearer test-token");
    assert.equal(headers.has("Content-Type"), false);
  }
});

test("profile and group requests reject a missing or different session before HTTP", async () => {
  for (const sessionUserId of [null, "another-user"]) {
    const profile = loadBrowserApiWithMocks<ProfileApi>("profile", { sessionUserId });
    const groups = loadBrowserApiWithMocks<GroupApi>("groups", { sessionUserId });
    await assert.rejects(
      profile.api.deleteProfileAvatar("current-user", new AbortController().signal),
      /다시 로그인/,
    );
    await assert.rejects(groups.api.fetchGroupOverview({ userId: "current-user" }), /다시 로그인/);
    assert.equal(profile.requests.length + groups.requests.length, 0);
  }
});

test("group query options preserve encoded identifiers, cancellation, and action payloads", async () => {
  const { api, requests } = loadBrowserApiWithMocks<GroupApi>("groups");
  const signal = new AbortController().signal;
  await api.fetchGroupOverview({ userId: "current-user", signal });
  await api.fetchGroupDetail({ userId: "current-user", groupId: "group / one", signal });
  await api.fetchSharedGroupList({
    userId: "current-user",
    groupId: "group / one",
    listId: "list&two",
    signal,
  });
  const action = { action: "savePollVotes" as const, groupId: "group-id", pollId: "poll-id", candidateIds: [] };
  await api.applyGroupAction({ userId: "current-user", action, signal });

  assert.deepEqual(
    requests.map((request) => request.url),
    [
      "/api/groups",
      "/api/groups?id=group%20%2F%20one",
      "/api/groups?id=group%20%2F%20one&list=list%26two",
      "/api/groups",
    ],
  );
  assert.deepEqual(
    requests.map((request) => request.options.method),
    ["GET", "GET", "GET", "POST"],
  );
  assert.deepEqual(JSON.parse(requests[3].options.body as string), action);
  assert.equal(new Headers(requests[3].options.headers).get("Content-Type"), "application/json");
  for (const request of requests) {
    assert.equal(request.options.signal, signal);
  }
});

test("browser API failures retain server error messages", async () => {
  const response = Response.json({ error: { message: "원래 서버 오류" } }, { status: 409 });
  const profile = loadBrowserApiWithMocks<ProfileApi>("profile", { response });
  const groups = loadBrowserApiWithMocks<GroupApi>("groups", { response });
  await assert.rejects(
    profile.api.fetchOwnProfile("current-user", new AbortController().signal),
    /원래 서버 오류/,
  );
  await assert.rejects(groups.api.fetchGroupOverview({ userId: "current-user" }), /원래 서버 오류/);
});

test("achievement reads and title changes retain validation, cache updates, and cancellation", async () => {
  const collection: AchievementCollection = {
    catalogVersion: achievementCatalogVersion,
    equippedTitle: "first-seat",
    population: { totalMembers: 1, calculatedAt: "2026-12-08T00:00:00Z" },
    achievements: achievements.map((achievement) => ({
      id: achievement.id,
      target: achievement.target,
      current: 0,
      unlockedAt: null,
      holderCount: 0,
    })),
  };
  const { api, requests, rememberedCollections } = loadBrowserApiWithMocks<AchievementApi>(
    "achievements",
    {
      response: Response.json(collection),
    },
  );
  const controller = new AbortController();
  await api.fetchAchievements("current-user", controller.signal);
  await api.equipAchievementTitle("current-user", controller.signal, "first-seat");
  assert.deepEqual(
    requests.map((request) => request.options.method),
    ["GET", "PUT"],
  );
  assert.equal(requests[0].options.body, undefined);
  assert.deepEqual(JSON.parse(requests[1].options.body as string), { titleId: "first-seat" });
  assert.equal(rememberedCollections.length, 2);
  controller.abort();
  await assert.rejects(api.fetchAchievements("current-user", controller.signal), {
    name: "AbortError",
  });
  assert.equal(requests.length, 2);

  const stale = loadBrowserApiWithMocks<AchievementApi>("achievements", {
    response: Response.json({ ...collection, catalogVersion: "outdated" }),
  });
  await assert.rejects(
    stale.api.fetchAchievements("current-user", new AbortController().signal),
    /새로고침/,
  );
  assert.equal(stale.rememberedCollections.length, 0);
});

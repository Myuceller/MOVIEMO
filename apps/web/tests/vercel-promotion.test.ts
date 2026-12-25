import assert from "node:assert/strict";
import test from "node:test";
import { promoteDeployment } from "../../../scripts/promote-vercel.mjs";

const settings = {
  VERCEL_ORG_ID: "team_test",
  VERCEL_PROJECT_ID: "prj_test",
  VERCEL_TOKEN: "test-token",
  DEPLOYMENT_URL: "https://moviemo-candidate.vercel.app",
};
const candidate = { id: "dpl_new", target: "production", readyState: "READY", projectId: "prj_test" };
const previous = { ...candidate, id: "dpl_old" };
const skipWait = async () => {};

test("promotion is scoped to one team and waits for the production domain to catch up", async () => {
  const calls: string[] = [];
  const replies = [
    Response.json(candidate),
    new Response(null, { status: 202 }),
    Response.json(previous),
    Response.json(candidate),
  ];
  const request: typeof fetch = async (input, options) => {
    const url = new URL(String(input));
    assert.equal(url.origin, "https://api.vercel.com");
    assert.equal(url.searchParams.get("teamId"), settings.VERCEL_ORG_ID);
    assert.equal(new Headers(options?.headers).get("Authorization"), "Bearer test-token");
    assert.equal(options?.redirect, "error");
    calls.push(`${options?.method} ${url.pathname}`);
    const reply = replies.shift();
    assert.ok(reply);
    return reply;
  };
  await promoteDeployment(settings, request, skipWait);
  assert.deepEqual(calls, [
    "GET /v13/deployments/moviemo-candidate.vercel.app",
    "POST /v10/projects/prj_test/promote/dpl_new",
    "GET /v13/deployments/moviemo-app.vercel.app",
    "GET /v13/deployments/moviemo-app.vercel.app",
  ]);
});

test("another project, a preview, an unfinished build or a missing deployment ID cannot receive traffic", async () => {
  for (const change of [{ projectId: "prj_other" }, { target: "preview" }, { readyState: "BUILDING" }, { id: null }]) {
    const request: typeof fetch = async (_, options) => {
      assert.equal(options?.method, "GET");
      return Response.json({ ...candidate, ...change });
    };
    await assert.rejects(promoteDeployment(settings, request, skipWait), /ready production deployment/);
  }
});

test("a rejected promotion reports the status without printing the response body", async () => {
  const request: typeof fetch = async (_, options) => options?.method === "POST"
    ? new Response("private response", { status: 404 })
    : Response.json(candidate);
  await assert.rejects(promoteDeployment(settings, request, skipWait), { message: "Promotion failed (HTTP 404)." });
});

test("an unchanged domain fails verification without sending another promotion", async () => {
  let promotions = 0;
  const request: typeof fetch = async (_, options) => {
    if (options?.method === "POST") {
      promotions++;
      return new Response(null, { status: 201 });
    }
    return Response.json(promotions ? previous : candidate);
  };
  await assert.rejects(promoteDeployment(settings, request, skipWait), /could not verify/);
  assert.equal(promotions, 1);
});

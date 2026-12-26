import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { deleteAccountAndSignOut, signOutMatchingAccount } from "../src/lib/api/account-deletion";

const confirmation = { expectedUserId: "owner", confirmation: "회원 탈퇴" };

function setup(t: TestContext, response: Response | null) {
  const requests: Request[] = [];
  const signOutScopes: string[] = [];
  let userId: string | null = "owner";
  const auth = {
    async getSession() {
      const session = userId ? { user: { id: userId }, access_token: "test-token" } : null;
      return { data: { session }, error: null };
    },
    async signOut(options: { scope: "local" }) {
      signOutScopes.push(options.scope);
      return { error: null };
    },
  };
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    requests.push(new Request(new URL(url, "https://moviemo.example"), options));
    if (!response) throw new Error("응답을 받기 전에 연결이 끊김");
    return response.clone();
  });
  return { auth, requests, signOutScopes, setUser(id: string | null) { userId = id; } };
}

test("확인 문구, 세션 또는 계정이 맞지 않으면 탈퇴 요청을 보내지 않는다", async t => {
  const { auth, requests, signOutScopes, setUser } = setup(t, null);
  const wrongConfirmation = { ...confirmation, confirmation: "회원탈퇴" };
  assert.equal((await deleteAccountAndSignOut(auth, wrongConfirmation)).status, "failed");
  setUser(null);
  assert.equal((await deleteAccountAndSignOut(auth, confirmation)).status, "reauthenticate");
  setUser("other");
  assert.equal((await deleteAccountAndSignOut(auth, confirmation)).status, "account_changed");
  assert.equal(await signOutMatchingAccount(auth, "owner"), "account_changed");
  assert.equal(requests.length, 0);
  assert.equal(signOutScopes.length, 0);
});

test("로그인한 계정과 직접 입력한 문구를 DELETE로 보내고 성공하면 이 기기에서 로그아웃한다", async t => {
  const { auth, requests, signOutScopes } = setup(t, new Response(null, { status: 204 }));
  const result = await deleteAccountAndSignOut(auth, confirmation);
  assert.deepEqual(result, { status: "deleted", signOutFailed: false });
  assert.equal(requests.length, 1);
  const [request] = requests;
  assert.equal(request.url, "https://moviemo.example/api/account");
  assert.equal(request.method, "DELETE");
  assert.equal(request.cache, "no-store");
  assert.equal(request.headers.get("Authorization"), "Bearer test-token");
  assert.equal(request.headers.get("Content-Type"), "application/json");
  assert.deepEqual(await request.json(), confirmation);
  assert.deepEqual(signOutScopes, ["local"]);
});

test("잔여 자료 정리를 구분하고 응답 전에 다른 계정으로 바뀌었으면 로그아웃하지 않는다", async t => {
  const pending = Response.json({ status: "cleanup_pending" }, { status: 202 });
  const { auth, signOutScopes, setUser } = setup(t, pending);
  const result = await deleteAccountAndSignOut(auth, confirmation);
  assert.deepEqual(result, { status: "cleanup_pending", signOutFailed: false });
  assert.deepEqual(signOutScopes, ["local"]);

  const deletion = deleteAccountAndSignOut(auth, confirmation);
  setUser("new-user");
  assert.equal((await deletion).status, "cleanup_pending");
  assert.deepEqual(signOutScopes, ["local"]);
});

test("로그아웃이 실패해도 이미 완료된 탈퇴를 다시 요청하지 않는다", async t => {
  const { auth, requests } = setup(t, new Response(null, { status: 204 }));
  t.mock.method(auth, "signOut", async () => { throw new Error("연결 실패"); });
  const result = await deleteAccountAndSignOut(auth, confirmation);
  assert.deepEqual(result, { status: "deleted", signOutFailed: true });
  assert.equal(requests.length, 1);
});

test("재인증·연결 해제 실패·중복·미확정 응답에서는 자동 재시도나 로그아웃을 하지 않는다", async t => {
  const scenarios = [
    [401, "INVALID_SESSION", "reauthenticate"],
    [403, "REAUTHENTICATION_REQUIRED", "reauthenticate"],
    [409, "ACCOUNT_CHANGED", "account_changed"],
    [409, "DELETION_IN_PROGRESS", "in_progress"],
    [503, "KAKAO_UNLINK_FAILED", "failed"],
    [503, "KAKAO_UNLINK_UNAVAILABLE", "failed"],
    [503, "DELETION_UNCERTAIN", "uncertain"],
    [202, "UNEXPECTED_BODY", "uncertain"],
    [0, "NETWORK_FAILURE", "uncertain"],
  ] as const;
  for (const [status, code, expected] of scenarios) {
    await t.test(code, async subtest => {
      const response = status ? Response.json({ error: { code } }, { status }) : null;
      const { auth, requests, signOutScopes } = setup(subtest, response);
      const result = await deleteAccountAndSignOut(auth, confirmation);
      assert.equal(result.status, expected);
      assert.equal(requests.length, 1);
      assert.equal(signOutScopes.length, 0);
    });
  }
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { GET as getMobileConfig } from "../src/app/api/auth/mobile-config/route";
import { completeAuthReturn } from "../src/lib/supabase/complete-auth-return";

const state = "abcdef0123456789".repeat(2);
const code = "app-auth-code-400000";
const callback = "https://web.invalid/auth/callback";
async function unexpectedExchange(): Promise<never> {
  assert.fail("앱 인증 코드를 웹 세션으로 교환했습니다.");
}

for (const [stateParam, appId] of [
  ["moviemo_state", "com.myuceller.moviemo"],
  ["app_state", "com.myuceller.scenelog"],
]) {
  test(appId + " 로그인은 요청한 앱으로만 돌아가고 웹 세션을 만들지 않는다", async () => {
    const url = new URL(callback + "?code=" + code + "#" + stateParam + "=" + state);
    const destination = appId + "://auth/callback?state=" + state;
    assert.deepEqual(await completeAuthReturn(url, false, unexpectedExchange), {
      status: "return-to-app", href: destination + "&code=" + code,
    });
    for (const search of [
      "?code=bad", "?error=denied", "?code=" + code + "&next=https://other.invalid", "?code=" + code + "&code=" + code,
    ]) {
      url.search = search;
      assert.deepEqual(await completeAuthReturn(url, false, unexpectedExchange), {
        status: "return-to-app", href: destination + "&error=1",
      });
    }
  });
}

test("앱 상태값 오염, 중복, 다른 경로는 이동과 세션 교환을 모두 중단한다", async () => {
  for (const href of [
    callback + "?code=" + code + "#moviemo_state=bad",
    callback + "?code=" + code + "#moviemo_state=" + state + "&app_state=" + state,
    callback + "?code=" + code + "#moviemo_state=" + state + "&scheme=other",
    callback + "?code=" + code + "#moviemo_state=" + state + "&moviemo_state=" + state,
    `${callback}?code=${code}#app_state=bad`,
    `${callback}?code=${code}#app_state=${state}&app_state=${state}`,
    `${callback}?code=${code}#app_state=${state}&next=/app`,
    `https://web.invalid/login?code=${code}#app_state=${state}`,
  ]) {
    assert.equal((await completeAuthReturn(new URL(href), false, unexpectedExchange)).status, "failed");
  }
});

test("앱 설정에는 HTTPS 원본 주소와 공개 키만 담고 잘못된 설정 값은 오류에 노출하지 않는다", async t => {
  const previous = process.env;
  t.after(() => { process.env = previous; });
  process.env = { ...previous, NEXT_PUBLIC_SUPABASE_URL: "https://project.invalid/path?query=secret",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture", SUPABASE_SECRET_KEY: "sb_secret_fixture" };
  const response = getMobileConfig();
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { url: "https://project.invalid", key: "sb_publishable_fixture" });
  for (const url of ["http://project.invalid", "https://username:password@project.invalid"]) {
    process.env.NEXT_PUBLIC_SUPABASE_URL = url;
    assert.equal(getMobileConfig().status, 503);
  }
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://project.invalid";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_secret_fixture";
  assert.deepEqual(await getMobileConfig().json(), { error: { code: "AUTH_NOT_CONFIGURED" } });
});

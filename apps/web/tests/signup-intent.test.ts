import assert from "node:assert/strict";
import { test } from "node:test";
import type { User } from "@supabase/supabase-js";
import { signupPolicy, type SignupConsent } from "../src/lib/signup-policy";
import { completeAuthReturn } from "../src/lib/supabase/complete-auth-return";
import {
  prepareSocialCallback,
  takeEmailSignupConsent,
  withEmailSignupConsent,
} from "../src/lib/supabase/signup-intent";

const consent: SignupConsent = {
  termsVersion: signupPolicy.termsVersion,
  privacyVersion: signupPolicy.privacyVersion,
  termsAccepted: true,
  privacyAcknowledged: true,
  ageConfirmed: true,
};
const user: User = {
  id: "fixture",
  email: "member@example.org",
  aud: "authenticated",
  user_metadata: {},
  app_metadata: {},
  created_at: signupPolicy.startsAt,
};

test("이메일 인증을 실행한 계정의 선택만 한 번 이어받고 실패한 시도의 선택은 버린다", async () => {
  await withEmailSignupConsent("Member@example.org", consent, async () => {
    assert.equal(takeEmailSignupConsent({ ...user, email: "other@example.org" }), undefined);
    assert.deepEqual(takeEmailSignupConsent(user), consent);
    assert.equal(takeEmailSignupConsent(user), undefined);
  });
  await assert.rejects(withEmailSignupConsent("member@example.org", consent, async () => {
    throw new Error("verification failed");
  }));
  assert.equal(takeEmailSignupConsent(user), undefined);
});

test("가입을 선택한 소셜 콜백만 현재 동의를 한 번 이어받고 취소·만료·일반 첫 로그인은 직접 확인한다", async t => {
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  const storage = new Map<string, string>();
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
  });
  t.after(() => {
    if (previousStorage) Object.defineProperty(globalThis, "sessionStorage", previousStorage);
    else Reflect.deleteProperty(globalThis, "sessionStorage");
  });

  const callback = "https://example.org/auth/callback#next=%2Fapp%23friends";
  const exchange = async () => ({
    data: {
      user,
      session: { user, access_token: "fixture", refresh_token: "fixture", expires_in: 3600, token_type: "bearer" as const },
    },
    error: null,
  });
  async function pendingConsent(url: string) {
    const returned = new URL(url);
    returned.searchParams.set("code", "fixture");
    const result = await completeAuthReturn(returned, false, exchange);
    assert.equal(result.status, "signup");
    assert.equal(result.destination, "/app#friends");
    return result.consent;
  }

  const approved = prepareSocialCallback(callback, consent);
  assert.equal(await pendingConsent(callback), undefined);
  assert.deepEqual(await pendingConsent(approved), consent);
  assert.equal(await pendingConsent(approved), undefined);

  const cancelled = new URL(prepareSocialCallback(callback, consent));
  cancelled.searchParams.set("error", "access_denied");
  assert.equal((await completeAuthReturn(cancelled, false, exchange)).status, "failed");
  assert.equal(storage.size, 0);

  const stale = prepareSocialCallback(callback, { ...consent, termsVersion: "old" });
  assert.equal(await pendingConsent(stale), undefined);
  const expired = prepareSocialCallback(callback, consent);
  const now = Date.now();
  t.mock.method(Date, "now", () => now + 16 * 60 * 1000);
  assert.equal(await pendingConsent(expired), undefined);
});

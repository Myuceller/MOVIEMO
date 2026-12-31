import assert from "node:assert/strict";
import { test } from "node:test";
import type { User } from "@supabase/supabase-js";
import { GET as readAccount } from "../src/app/api/auth/me/route";
import { POST as acceptConsent } from "../src/app/api/auth/signup-consent/route";
import { signupConsentKey, signupPolicy, type SignupConsent } from "../src/lib/signup-policy";
import { requireSignupConsent } from "../src/server/auth/authenticate";
import { createSignupConsentHandler } from "../src/server/auth/signup-consent";
import { ApiError } from "../src/server/http/errors";

const consent: SignupConsent = {
  termsVersion: signupPolicy.termsVersion,
  privacyVersion: signupPolicy.privacyVersion,
  termsAccepted: true,
  privacyAcknowledged: true,
  ageConfirmed: true,
};
const receipt = { ...consent, acceptedAt: signupPolicy.startsAt };
const newMember: User = {
  id: "2e5f619f-8561-4b6d-a32d-c7f529d93b84",
  created_at: signupPolicy.startsAt,
  aud: "authenticated",
  app_metadata: {},
  user_metadata: { [signupConsentKey]: receipt },
};
const headers = { authorization: "Bearer test-session", "content-type": "application/json" };

function consentRequest(body: unknown = consent) {
  return new Request("https://app.invalid/api/auth/signup-consent", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

test("가입 동의는 검증한 계정에만 저장하고 재요청과 기존 회원의 기록은 덮어쓰지 않는다", async () => {
  let user = newMember;
  const savedIds: string[] = [];
  const accept = createSignupConsentHandler(async () => user, async (userId) => {
    savedIds.push(userId);
    user = { ...user, app_metadata: { [signupConsentKey]: receipt } };
  });

  const response = await accept(consentRequest({ ...consent, userId: "other" }));
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal((await accept(consentRequest())).status, 204);
  const beforePolicy = new Date(Date.parse(signupPolicy.startsAt) - 1).toISOString();
  user = { ...newMember, id: "existing", created_at: beforePolicy, user_metadata: {} };
  assert.equal(requireSignupConsent(user), user);
  assert.equal((await accept(consentRequest())).status, 204);
  assert.deepEqual(savedIds, [newMember.id]);
});

test("처리방침 안내 개정 전의 유효한 서버 기록만 유지하고 종전 버전의 신규 제출은 거절한다", async (context) => {
  const priorConsent = { ...consent, termsVersion: "2026-12-22-draft.1", privacyVersion: "2026-12-22-draft.1" };
  const priorReceipt = { ...priorConsent, acceptedAt: signupPolicy.startsAt };
  const member = { ...newMember, app_metadata: { [signupConsentKey]: priorReceipt } };
  assert.equal(requireSignupConsent(member), member);
  const intermediateReceipt = { ...priorReceipt, privacyVersion: "2026-12-23.1" };
  const intermediateMember = { ...newMember, app_metadata: { [signupConsentKey]: intermediateReceipt } };
  assert.equal(requireSignupConsent(intermediateMember), intermediateMember);
  const previousReceipt = { ...receipt, termsVersion: "2026-12-23.1", privacyVersion: "2026-12-23.2" };
  const previousMember = { ...newMember, app_metadata: { [signupConsentKey]: previousReceipt } };
  assert.equal(requireSignupConsent(previousMember), previousMember);
  const priorAppReceipt = { ...receipt, termsVersion: "2026-12-25.1", privacyVersion: "2026-12-25.1" };
  const priorAppMember = { ...newMember, app_metadata: { [signupConsentKey]: priorAppReceipt } };
  assert.equal(requireSignupConsent(priorAppMember), priorAppMember);
  const december29Receipt = { ...receipt, termsVersion: "2026-12-29.1", privacyVersion: "2026-12-29.1" };
  const existingMember = { ...newMember, app_metadata: { [signupConsentKey]: december29Receipt } };
  assert.equal(requireSignupConsent(existingMember), existingMember);
  for (const invalidReceipt of [
    { ...december29Receipt, termsVersion: signupPolicy.termsVersion },
    { ...priorAppReceipt, termsVersion: signupPolicy.termsVersion },
    { ...previousReceipt, termsVersion: signupPolicy.termsVersion },
    { ...previousReceipt, privacyVersion: signupPolicy.privacyVersion },
    priorConsent,
    { ...priorReceipt, termsVersion: "old" },
    { ...priorReceipt, privacyVersion: signupPolicy.privacyVersion },
    { ...priorReceipt, termsVersion: signupPolicy.termsVersion },
    { ...priorReceipt, privacyAcknowledged: false },
    { ...priorReceipt, acceptedAt: "invalid" },
  ]) {
    const incomplete = { ...newMember, app_metadata: { [signupConsentKey]: invalidReceipt } };
    assert.throws(() => requireSignupConsent(incomplete), (error: unknown) =>
      error instanceof ApiError && error.code === "SIGNUP_CONSENT_REQUIRED");
  }

  const save = context.mock.fn(async () => {});
  const accept = createSignupConsentHandler(async () => newMember, save);
  assert.equal((await accept(consentRequest(december29Receipt))).status, 400);
  assert.equal((await accept(consentRequest(priorAppReceipt))).status, 400);
  assert.equal((await accept(consentRequest(previousReceipt))).status, 400);
  assert.equal((await accept(consentRequest(priorConsent))).status, 400);
  assert.equal((await accept(consentRequest(intermediateReceipt))).status, 400);
  assert.equal(save.mock.callCount(), 0);
  assert.equal((await accept(consentRequest())).status, 204);
  assert.equal(save.mock.callCount(), 1);
});

test("이전 약관이나 방침 버전, 미체크와 누락은 저장 전에 거절한다", async (context) => {
  const save = context.mock.fn(async () => {});
  const accept = createSignupConsentHandler(async () => newMember, save);
  for (const change of [
    { termsVersion: "old" },
    { privacyVersion: "old" },
    { termsAccepted: false },
    { privacyAcknowledged: false },
    { ageConfirmed: false },
    { termsAccepted: undefined },
    { privacyAcknowledged: undefined },
    { ageConfirmed: undefined },
  ]) {
    const response = await accept(consentRequest({ ...consent, ...change }));
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error.code, "CONSENT_REQUIRED");
  }
  assert.equal(save.mock.callCount(), 0);
});

test("세션을 확인할 수 없으면 동의를 저장하지 않는다", async (context) => {
  const save = context.mock.fn(async () => {});
  const accept = createSignupConsentHandler(undefined, save);
  const request = consentRequest();
  request.headers.delete("authorization");
  const response = await accept(request);
  assert.equal(response.status, 401);
  assert.equal(save.mock.callCount(), 0);
});

test("서버 기록도 버전이 다르거나 동의 시각이 유효하지 않으면 다시 확인한다", () => {
  for (const invalidReceipt of [
    { ...receipt, privacyVersion: "old" },
    { ...receipt, termsVersion: "old" },
    { ...receipt, acceptedAt: "invalid" },
    consent,
  ]) {
    const user = { ...newMember, app_metadata: { [signupConsentKey]: invalidReceipt } };
    assert.throws(() => requireSignupConsent(user), (error: unknown) =>
      error instanceof ApiError && error.code === "SIGNUP_CONSENT_REQUIRED");
  }
});

test("회원 API는 사용자가 쓴 동의 정보 대신 서버가 저장을 확인한 기록만 인정한다", async (context) => {
  const authUrl = "https://auth.invalid";
  for (const [name, value] of Object.entries({
    NEXT_PUBLIC_SUPABASE_URL: authUrl,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
    SUPABASE_SECRET_KEY: "test-admin-key",
  })) {
    const previous = process.env[name];
    process.env[name] = value;
    context.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }

  let user = newMember;
  let shouldPersist = false;
  context.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    if (request.method === "GET") {
      assert.equal(request.url, `${authUrl}/auth/v1/user`);
      assert.equal(request.headers.get("authorization"), headers.authorization);
      return Response.json(user);
    }
    assert.equal(request.method, "PUT");
    assert.equal(request.url, `${authUrl}/auth/v1/admin/users/${user.id}`);
    const { app_metadata: metadata } = await request.json();
    const { acceptedAt, ...savedConsent } = metadata[signupConsentKey];
    assert.deepEqual(savedConsent, consent);
    assert.ok(Number.isFinite(Date.parse(acceptedAt)));
    assert.notEqual(acceptedAt, "2001-01-01T00:00:00Z");
    if (shouldPersist) user = { ...user, app_metadata: metadata };
    return Response.json(user);
  });

  const accountRequest = () => new Request("https://app.invalid/api/auth/me", { headers });
  const blocked = await readAccount(accountRequest());
  assert.equal(blocked.status, 403);
  assert.equal((await blocked.json()).error.code, "SIGNUP_CONSENT_REQUIRED");

  // 관리자 API가 성공 상태를 반환해도 동의 정보가 빠진 응답이면 완료로 처리하지 않는다.
  const failed = await acceptConsent(consentRequest());
  assert.equal(failed.status, 503);
  assert.equal((await failed.json()).error.code, "CONSENT_SAVE_FAILED");
  assert.equal((await readAccount(accountRequest())).status, 403);

  shouldPersist = true;
  const saved = await acceptConsent(consentRequest({ ...consent, acceptedAt: "2001-01-01T00:00:00Z" }));
  assert.equal(saved.status, 204);
  const account = await readAccount(accountRequest());
  assert.equal(account.status, 200);
  assert.equal((await account.json()).user.id, user.id);
});

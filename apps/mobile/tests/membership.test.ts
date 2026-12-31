import assert from "node:assert/strict";
import { test } from "node:test";
import { getTranslator } from "@moviemo/i18n";
import { getClientLocale, setClientLocale } from "@moviemo/i18n/store";
import {
  checkMembership, emptyAgreements, prepareMembership, saveAgreements, withdrawMember,
} from "../src/auth/membership";

const origin = "https://app.example";
const member = { access_token: "fixture", user: { id: "member", is_anonymous: false } };
const agreed = { ageConfirmed: true, privacyAcknowledged: true, termsAccepted: true };
const pending = () => Response.json({ error: { code: "SIGNUP_CONSENT_REQUIRED" } }, { status: 403 });

test("미완료 계정의 로그인·기기 복원만으로 동의하거나 기록을 보내지 않는다", async context => {
  const fetch = context.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, origin + "/api/auth/me");
    assert.equal(init.method, undefined);
    assert.equal(new Headers(init.headers).get("Authorization"), "Bearer fixture");
    return pending();
  });
  assert.equal(await checkMembership(origin, member), "consent");
  assert.equal(await prepareMembership(origin, member, new AbortController().signal), "consent");
  const cancelled = new AbortController();
  cancelled.abort();
  assert.equal(await prepareMembership(origin, member, cancelled.signal, agreed), "consent");
  assert.equal(fetch.mock.callCount(), 3);
});

test("가입한 회원과 기존 약관 적용 여부는 서버 결과로 판단하고 계정이 바뀌거나 확인이 실패하면 중단한다", async context => {
  const responses = [
    Response.json({ user: { id: "member" } }),
    Response.json({ user: { id: "another" } }),
    Response.json({ error: { code: "AUTH_UNAVAILABLE" } }, { status: 503 }),
  ];
  const fetch = context.mock.method(globalThis, "fetch", async () => responses.shift());
  assert.equal(await prepareMembership(origin, member, new AbortController().signal, agreed), "ready");
  await assert.rejects(checkMembership(origin, member), { code: "account_changed" });
  await assert.rejects(checkMembership(origin, member), { code: "AUTH_UNAVAILABLE" });
  assert.equal(fetch.mock.callCount(), 3);
});

test("연령·약관·처리방침 중 하나라도 빠지면 동의를 전송하지 않고 직접 확인한 최신 문서만 저장한다", async context => {
  const fetch = context.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    if (url.endsWith("/api/auth/me")) return pending();
    assert.equal(url, origin + "/api/auth/signup-consent");
    assert.equal(init.method, "POST");
    assert.equal(init.redirect, "error");
    assert.deepEqual(JSON.parse(String(init.body)), {
      termsVersion: "2026-12-31.1", privacyVersion: "2026-12-31.1", ...agreed,
    });
    return new Response(null, { status: 204 });
  });
  for (const key of Object.keys(emptyAgreements())) {
    await assert.rejects(saveAgreements(origin, member, { ...agreed, [key]: false }), { code: "CONSENT_REQUIRED" });
  }
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(await prepareMembership(origin, member, new AbortController().signal, agreed), "ready");
  assert.equal(fetch.mock.callCount(), 2);
});

test("탈퇴 문구 확인 뒤 Apple 인증을 요청하고 취소하면 삭제 요청을 보내지 않는다", async context => {
  const fetch = context.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, origin + "/api/account");
    assert.equal(init.method, "DELETE");
    assert.deepEqual(JSON.parse(String(init.body)), {
      expectedUserId: member.user.id, confirmation: "회원 탈퇴", appleAuthorizationCode: "fresh-code",
      appleBundleId: "com.myuceller.moviemo",
    });
    return new Response(null, { status: 204 });
  });
  const requestCode = context.mock.fn(async () => "fresh-code");
  await assert.rejects(withdrawMember(origin, member, "", requestCode), { code: "CONFIRMATION_REQUIRED" });
  assert.equal(requestCode.mock.callCount(), 0);
  assert.equal(await withdrawMember(origin, member, "회원 탈퇴", async () => null), "cancelled");
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(await withdrawMember(origin, member, "회원 탈퇴", requestCode), "deleted");
  assert.equal(fetch.mock.callCount(), 1);
});

test("영어 탈퇴 문구를 정확히 확인한 경우에만 기존 API 확인 값을 보낸다", async context => {
  const previousLocale = getClientLocale();
  context.after(() => setClientLocale(previousLocale));
  setClientLocale("en");
  const phrase = getTranslator("en")("회원 탈퇴");
  assert.notEqual(phrase, "회원 탈퇴");
  const fetch = context.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, origin + "/api/account");
    assert.equal(new Headers(init.headers).get("Accept-Language"), "en");
    assert.deepEqual(JSON.parse(String(init.body)), { expectedUserId: "member", confirmation: "회원 탈퇴" });
    return new Response(null, { status: 204 });
  });
  for (const input of ["", "회원 탈퇴", phrase + " "]) {
    await assert.rejects(withdrawMember(origin, member, input), { code: "CONFIRMATION_REQUIRED" });
  }
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(await withdrawMember(origin, member, phrase), "deleted");
  assert.equal(fetch.mock.callCount(), 1);
});

test("삭제 확인 문구와 본인 ID를 검증하고 재인증, 정리 지연, 완료를 서로 구분한다", async context => {
  const responses = [
    Response.json({ error: { code: "REAUTHENTICATION_REQUIRED" } }, { status: 403 }),
    Response.json({ status: "cleanup_pending" }, { status: 202 }),
    new Response(null, { status: 204 }),
  ];
  const fetch = context.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, origin + "/api/account");
    assert.equal(init.method, "DELETE");
    assert.equal(new Headers(init.headers).get("Authorization"), "Bearer fixture");
    assert.deepEqual(JSON.parse(String(init.body)), { expectedUserId: "member", confirmation: "회원 탈퇴" });
    return responses.shift();
  });
  const guest = { ...member, user: { id: "guest", is_anonymous: true } };
  await assert.rejects(withdrawMember(origin, guest, "회원 탈퇴"), { code: "CONFIRMATION_REQUIRED" });
  await assert.rejects(withdrawMember(origin, member, ""), { code: "CONFIRMATION_REQUIRED" });
  assert.equal(fetch.mock.callCount(), 0);
  await assert.rejects(withdrawMember(origin, member, "회원 탈퇴"), { code: "REAUTHENTICATION_REQUIRED" });
  assert.equal(await withdrawMember(origin, member, "회원 탈퇴"), "cleanup_pending");
  assert.equal(await withdrawMember(origin, member, "회원 탈퇴"), "deleted");
});

test("게스트 삭제 요청은 계정 종류와 ID를 확인하고 202와 204만 각각 정리 중과 완료로 처리한다", async t => {
  const guest = { access_token: "guest-token", user: { id: "guest-id", is_anonymous: true } };
  const replies = [
    Response.json({ status: "cleanup_pending" }),
    Response.json({ status: "cleanup_pending" }, { status: 202 }),
    new Response(null, { status: 204 }),
  ];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    assert.equal(new Headers(init.headers).get("X-Account-Type"), "guest");
    assert.equal(new Headers(init.headers).get("Authorization"), "Bearer guest-token");
    assert.deepEqual(JSON.parse(String(init.body)), { expectedUserId: "guest-id", confirmation: "게스트 삭제" });
    return replies.shift();
  });
  await assert.rejects(withdrawMember(origin, guest, "게스트 삭제"), { code: "INVALID_RESPONSE" });
  assert.equal(await withdrawMember(origin, guest, "게스트 삭제"), "cleanup_pending");
  assert.equal(await withdrawMember(origin, guest, "게스트 삭제"), "deleted");
  assert.equal(replies.length, 0);
});

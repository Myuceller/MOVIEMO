import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { AuthApiError, type Session, type User } from "@supabase/supabase-js";
import {
  createSignupCooldown,
  getResendSeconds,
  normalizeSignupCode,
  signupCodeLength,
  verifySignupCode,
} from "../src/lib/supabase/signup-code";

const email = "movie@example.com";
const user: User = {
  id: "signup-user",
  aud: "authenticated",
  app_metadata: {},
  user_metadata: {},
  created_at: "2026-12-01T00:00:00Z",
};
const session: Session = {
  user,
  access_token: "test-access-token",
  refresh_token: "test-refresh-token",
  token_type: "bearer",
  expires_in: 3600,
};

test("pasted signup digits keep leading zero and request an email OTP session", async () => {
  const token = normalizeSignupCode(" ０４２-６１８\n");
  assert.equal(token, "042618");
  const result = await verifySignupCode({
    async verifyOtp(params) {
      assert.deepEqual(params, { email, token: "042618", type: "email" });
      return { data: { session, user }, error: null };
    },
  }, email, token);
  assert.deepEqual(result, { verified: true });
});

test("incomplete, malformed and longer codes never make verification requests", async () => {
  for (const code of ["", "12345", "1234567", "12345678", "12345a"]) {
    const result = await verifySignupCode({
      async verifyOtp() { assert.fail("invalid code submitted"); },
    }, email, code);
    assert.equal(result.verified, false);
  }
});

test("incorrect or expired codes prompt a retry without leaking server details", async () => {
  const result = await verifySignupCode({
    async verifyOtp() {
      return {
        data: { session: null, user: null },
        error: new AuthApiError("server detail", 403, "otp_expired"),
      };
    },
  }, email, "123456");
  assert.equal(result.verified, false);
  assert.match(result.message, /번호.*만료/);
  assert.doesNotMatch(result.message, /링크|123456|server detail/);
});

test("verification without a session does not report a successful login", async () => {
  const result = await verifySignupCode({
    async verifyOtp() { return { data: { session: null, user }, error: null }; },
  }, email, "123456");
  assert.equal(result.verified, false);
  assert.match(result.message, /로그인/);
});

test("resend uses the address and a 60-second deadline even after a background pause", () => {
  const cooldown = createSignupCooldown("Movie@Example.com", 1_000);
  assert.equal(cooldown.email, email);
  assert.equal(getResendSeconds(cooldown.availableAtMs, 1_000), 60);
  assert.equal(getResendSeconds(cooldown.availableAtMs, 60_999), 1);
  assert.equal(getResendSeconds(cooldown.availableAtMs, 61_000), 0);
  assert.equal(getResendSeconds(cooldown.availableAtMs, 121_000), 0);
});

test("the signup template displays one OTP and no confirmation link", () => {
  const template = readFileSync(
    new URL("../../../docs/supabase/confirm-signup.html", import.meta.url), "utf8",
  );
  assert.deepEqual(template.match(/{{.*?}}/g), ["{{ .Token }}"]);
  assert.match(template, new RegExp(signupCodeLength + "자리"));
  assert.doesNotMatch(template, /ConfirmationURL|href=|SceneLog|씬로그/i);
});

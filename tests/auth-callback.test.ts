import assert from "node:assert/strict";
import { test } from "node:test";
import { AuthApiError } from "@supabase/supabase-js";
import type { Session, User } from "@supabase/supabase-js";
import { completeAuthReturn } from "../src/lib/supabase/complete-auth-return";
import { loginHref } from "../src/lib/supabase/auth-return-path";

const origin = "https://scenelog.example";
const user: User = {
  id: "fixture-user",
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

test("valid OAuth callback exchanges the code and returns to the original screen", async () => {
  const destination = "/app?movie=157336#diary";
  const callback = new URL("/auth/callback?code=test-code", origin);
  callback.hash = new URLSearchParams({ next: destination }).toString();

  const result = await completeAuthReturn(callback, false, async (code) => {
    assert.equal(code, "test-code");
    return { data: { session, user }, error: null };
  });
  assert.deepEqual(result, { status: "signed-in", destination });
});

test("cancelled OAuth callback offers a retry that keeps the destination", async () => {
  const destination = "/movies/157336";
  const callback = new URL("/auth/callback?error=access_denied&error_description=provider-details", origin);
  callback.hash = new URLSearchParams({ next: destination }).toString();

  const result = await completeAuthReturn(callback, false, async () => {
    assert.fail("Cancelled login must not exchange a code");
  });
  assert.equal(result.status, "failed");
  assert.equal(result.retryHref, loginHref(destination));
  assert.match(result.message, /취소/);
  assert.doesNotMatch(result.message, /provider-details/);
});

test("an expired confirmation email asks for a new link instead of reporting cancellation", async () => {
  const callback = new URL("/auth/callback?error=access_denied&error_code=otp_expired", origin);
  callback.hash = new URLSearchParams({ next: "/app#diary" }).toString();
  let didExchangeCode = false;

  const result = await completeAuthReturn(callback, false, async () => {
    didExchangeCode = true;
    return { data: { session, user }, error: null };
  });

  assert.equal(didExchangeCode, false);
  assert.equal(result.status, "failed");
  assert.equal(result.retryHref, loginHref("/app#diary"));
  assert.match(result.message, /만료.*새 링크/);
});

test("an expired reset code asks for a new link", async () => {
  const callback = new URL("/auth/reset-password?code=expired-code", origin);
  const result = await completeAuthReturn(callback, true, async () => ({
    data: { session: null, user: null },
    error: new AuthApiError("Flow state has expired", 403, "flow_state_expired"),
  }));

  assert.equal(result.status, "failed");
  assert.match(result.message, /만료.*새 링크/);
});

test("a rejected code exchange cannot complete login", async () => {
  const callback = new URL("/auth/callback?code=unusable#next=https%3A%2F%2Fother.example", origin);
  const result = await completeAuthReturn(callback, false, async () => {
    throw new Error("No verifier in this browser");
  });
  assert.equal(result.status, "failed");
  assert.equal(result.retryHref, "/login");
});

test("password reset requires a recovery code exchange", async () => {
  const callback = new URL("/auth/reset-password?code=test-code", origin);
  const ordinaryLogin = await completeAuthReturn(callback, true, async () => ({
    data: { session, user },
    error: null,
  }));
  assert.equal(ordinaryLogin.status, "failed");

  const recovery = await completeAuthReturn(callback, true, async () => ({
    data: { session, user, redirectType: "recovery" },
    error: null,
  }));
  assert.deepEqual(recovery, { status: "reset-ready" });
});

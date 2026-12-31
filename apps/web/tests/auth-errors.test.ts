import assert from "node:assert/strict";
import test from "node:test";
import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { authMessage } from "../src/lib/supabase/auth-errors";

test("인증 응답을 못 받은 경우와 서버에서 오류를 보낸 경우를 구분한다", () => {
  const connectionError = new AuthRetryableFetchError("Failed to fetch", 0);
  const serverError = new AuthRetryableFetchError("Service Unavailable", 503);
  assert.equal(authMessage(connectionError), "인증 서버의 응답이 없어요. 네트워크 연결을 확인해 주세요.");
  assert.equal(authMessage(serverError), "인증 서버에 문제가 있어요. 잠시 후 다시 시도해 주세요.");
  assert.equal(authMessage({ status: 500 }), authMessage(serverError));
});

test("이메일 로그인 오류와 요청 제한은 인증 서버의 코드를 우선한다", () => {
  const credentialsError = new AuthApiError("Invalid login credentials", 400, "invalid_credentials");
  assert.equal(authMessage(credentialsError), "이메일 또는 비밀번호를 확인해 주세요.");
  assert.equal(authMessage({ status: 429 }), "요청이 많습니다. 잠시 후 다시 시도해 주세요.");
  assert.equal(authMessage({ status: 429, code: "over_email_send_rate_limit" }),
    "이메일 전송이 많습니다. 잠시 후 다시 시도해 주세요.");
  assert.equal(authMessage({ code: "email_not_confirmed" }), "메일로 받은 인증번호를 입력해 주세요.");
});

test("시간 초과, 요청 중단, 브라우저 저장소 오류를 구분한다", () => {
  assert.equal(authMessage({ code: "request_timeout" }), authMessage({ status: 408 }));
  assert.match(authMessage(new DOMException("", "TimeoutError")), /시간/);
  assert.match(authMessage(new DOMException("", "AbortError")), /중단/);
  assert.match(authMessage(new DOMException("", "QuotaExceededError")), /저장/);
});

test("모르는 인증 오류는 원문과 객체 속성을 노출하지 않는다", () => {
  const fallback = authMessage(null);
  assert.equal(typeof fallback, "string");
  assert.equal(authMessage(new Error("sensitive detail")), fallback);
  assert.equal(authMessage({ code: "constructor", message: "private" }), fallback);
  assert.equal(authMessage({ code: "__proto__" }), fallback);
  assert.notEqual(fallback, authMessage(new AuthRetryableFetchError("", 0)));
});

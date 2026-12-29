import assert from "node:assert/strict";
import { test } from "node:test";
import { getTranslator } from "@moviemo/i18n";
import { loginMethods, requirePasswordAccount } from "../src/auth/login-methods";

test("소셜 가입자의 연락용 주소는 비밀번호 재설정에 사용하지 않는다", () => {
  const email = "member@example.com";
  const social = loginMethods({ email, app_metadata: { provider: "google" } });
  assert.deepEqual(social.names, ["Google"]);
  assert.equal(social.recoveryEmail, undefined);
  const linked = loginMethods({ email, app_metadata: { providers: ["apple", "email"] } });
  assert.equal(linked.recoveryEmail, email);
  assert.deepEqual(linked.names, ["Apple", "이메일"]);
});

test("게스트와 소셜 회원의 연락용 이메일은 영문 설정에서도 재설정 대상으로 노출하지 않는다", () => {
  const email = "member@example.com";
  const t = getTranslator("en");
  const metadata = { providers: ["kakao", "email"] };
  const guest = loginMethods({ email, app_metadata: metadata, is_anonymous: true }, t);
  assert.deepEqual(guest, { names: [], recoveryEmail: undefined });
  const identities = [{ id: "1", user_id: "user", identity_id: "kakao-1", provider: "kakao" }];
  const social = loginMethods({ email, app_metadata: metadata, identities }, t);
  assert.deepEqual(social, { names: ["Kakao"], recoveryEmail: undefined });
  const linked = loginMethods({ email, app_metadata: metadata }, t);
  assert.deepEqual(linked, { names: ["Kakao", "Email"], recoveryEmail: email });
});

test("인증 이후 계정이 바뀌거나 게스트로 돌아간 경우 비밀번호를 변경할 수 없다", () => {
  const userId = "verified";
  assert.doesNotThrow(() => requirePasswordAccount({ id: userId, is_anonymous: false }, userId));
  for (const current of [undefined, { id: "other" }, { id: userId, is_anonymous: true }]) {
    assert.throws(() => requirePasswordAccount(current, userId), { code: "account_changed" });
  }
});

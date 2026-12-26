import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { createKakaoUnlinkHandler, queueKakaoUnlinkReview } from "../src/server/auth/kakao-unlink";
import { reviewKakaoUnlinks } from "../src/server/auth/kakao-unlink-review";
import { createCleanupDatabase } from "./cleanup-database";

const accountId = "00000000-0000-4100-8200-000000000001";
const kakaoId = "9007199254740993";
const validForm = "app_id=77&user_id=" + kakaoId + "&referrer_type=UNLINK_FROM_APPS";

function configureKakao(t: TestContext) {
  const originalKey = process.env.KAKAO_ADMIN_KEY;
  const originalAppId = process.env.KAKAO_APP_ID;
  process.env.KAKAO_ADMIN_KEY = "test-key";
  process.env.KAKAO_APP_ID = "77";
  t.after(() => {
    if (originalKey === undefined) delete process.env.KAKAO_ADMIN_KEY;
    else process.env.KAKAO_ADMIN_KEY = originalKey;
    if (originalAppId === undefined) delete process.env.KAKAO_APP_ID;
    else process.env.KAKAO_APP_ID = originalAppId;
  });
}

function webhook(body = validForm, authorization = "KakaoAK test-key", type = "application/x-www-form-urlencoded;charset=utf-8") {
  return new Request("https://moviemo.example/api/auth/kakao-unlink", {
    method: "POST",
    headers: { authorization, "content-type": type },
    body,
  });
}

test("연결 해제 웹훅은 서버 설정, 대표 키, 앱 ID와 제한된 폼을 확인한 뒤에만 작업을 예약한다", async t => {
  configureKakao(t);
  const handler = createKakaoUnlinkHandler(() => assert.fail("잘못된 요청은 DB에 접근하지 않아야 합니다."));
  assert.equal((await handler(webhook(validForm, "KakaoAK test-bad"))).status, 401);
  assert.equal((await handler(webhook(validForm, "Bearer test-key"))).status, 401);
  assert.equal((await handler(webhook(validForm, "KakaoAK test-key", "application/json"))).status, 415);
  assert.equal((await handler(webhook(validForm.replace("77", "78")))).status, 403);
  for (const invalid of [
    validForm + "&user_id=99", validForm + "&extra=1", validForm.replace(kakaoId, "0"),
    validForm.replace("UNLINK_FROM_APPS", "UNRECOGNIZED"), "app_id=77&user_id=88",
    validForm + "&group_user_token=" + "a".repeat(4096),
  ]) assert.equal((await handler(webhook(invalid))).status, 400);
  delete process.env.KAKAO_ADMIN_KEY;
  assert.equal((await handler(webhook())).status, 503);
});

test("카카오 신원과 일치하는 회원의 검토 알림만 남기고 중복 발송과 탈퇴를 처리한다", async t => {
  configureKakao(t);
  const { db, pool } = await createCleanupDatabase(t, { enableAuthTriggers: true });
  await db.exec(`
    CREATE TABLE auth.identities (
      user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
      provider text, provider_id text
    );
    INSERT INTO auth.users (id, deleted_at, is_anonymous) VALUES
      ('${accountId}', NULL, false),
      ('00000000-0000-4100-8200-000000000002', now(), false),
      ('00000000-0000-4100-8200-000000000003', NULL, true);
    INSERT INTO auth.identities VALUES
      ('${accountId}', 'kakao', '${kakaoId}'), ('${accountId}', 'google', '84'),
      ('00000000-0000-4100-8200-000000000002', 'kakao', '85'),
      ('00000000-0000-4100-8200-000000000003', 'kakao', '86');
  `);

  const pending: (() => Promise<void>)[] = [];
  const handler = createKakaoUnlinkHandler(
    operation => pending.push(operation),
    providerId => queueKakaoUnlinkReview(providerId, pool),
  );
  async function receive(body: string) {
    const response = await handler(webhook(body));
    assert.equal(response.status, 200);
    assert.equal(await response.text(), "");
    const operation = pending.shift();
    assert.ok(operation);
    await operation();
  }
  const list = () => reviewKakaoUnlinks(pool, ["--pending"]);
  for (const id of ["84", "85", "86", "87"]) await receive(validForm.replace(kakaoId, id));
  assert.deepEqual(await list(), []);

  await receive(validForm + "&group_user_token=discarded");
  const first = await db.query<{ user_id: string; requested_at: Date }>("SELECT * FROM moviemo.kakao_unlink_requests");
  assert.deepEqual(first.rows, [{ user_id: accountId, requested_at: first.rows[0].requested_at }]);
  await receive(validForm);
  assert.deepEqual(await list(), first.rows);

  await assert.rejects(reviewKakaoUnlinks(pool, [accountId]));
  assert.deepEqual(await reviewKakaoUnlinks(pool, [accountId, "--acknowledge"]), { acknowledged: true });
  assert.deepEqual(await list(), []);
  assert.equal((await db.query("SELECT id FROM auth.users WHERE id = $1", [accountId])).rows.length, 1);

  await receive(validForm.replace("UNLINK_FROM_APPS", "INCOMPLETE_SIGN_UP"));
  assert.equal((await db.query("SELECT * FROM moviemo.kakao_unlink_requests")).rows.length, 1);
  await db.query("DELETE FROM auth.users WHERE id = $1", [accountId]);
  assert.deepEqual(await list(), []);
});

test("DB 저장 실패 시 확인 응답과 로그에 인증키, 카카오 회원번호, 예외 본문이 남지 않는다", async t => {
  configureKakao(t);
  const errors = t.mock.method(console, "error", () => {});
  const tasks: (() => Promise<void>)[] = [];
  const handler = createKakaoUnlinkHandler(task => tasks.push(task), async id => {
    throw new Error("비공개 정보 " + id + process.env.KAKAO_ADMIN_KEY);
  });
  const response = await handler(webhook());
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "");
  assert.equal(errors.mock.callCount(), 0);
  await tasks[0]();
  assert.deepEqual(errors.mock.calls[0].arguments, ["카카오 연결 해제 검토 대기열 저장 실패"]);
});

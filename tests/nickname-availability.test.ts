import assert from "node:assert/strict";
import { test } from "node:test";
import { createNicknameChecker, isNicknameConflict } from "../src/server/social/nickname-availability";
import type { DatabasePool } from "../src/server/db/pool";

function fakePool(rows: unknown[]) {
  const calls: { sql: string; values?: unknown[] }[] = [];
  let released = 0;
  const pool = {
    connect: async () => ({
      query: async (sql: string, values?: unknown[]) => { calls.push({ sql, values }); return { rows }; },
      release: () => { released += 1; },
    }),
  } as unknown as DatabasePool;
  return { pool, calls, released: () => released };
}

test("a nickname nobody uses is available", async () => {
  const { pool, calls, released } = fakePool([]);
  assert.equal(await createNicknameChecker(() => pool)("새닉네임"), true);
  assert.match(calls[0].sql, /lower\(btrim\(display_name\)\) = lower\(btrim\(\$1\)\)/);
  assert.deepEqual(calls[0].values, ["새닉네임"]);
  assert.equal(released(), 1);
});

test("a nickname already on a profile is taken, and the connection is still released", async () => {
  const { pool, released } = fakePool([{ "?column?": 1 }]);
  assert.equal(await createNicknameChecker(() => pool)("고구마"), false);
  assert.equal(released(), 1);
});

test("only a clash on the nickname index counts as a nickname conflict", () => {
  assert.equal(isNicknameConflict({ code: "23505", constraint: "profiles_display_name_unique_idx" }), true);
  assert.equal(isNicknameConflict({ code: "23505", constraint: "profiles_pkey" }), false);
  assert.equal(isNicknameConflict({ code: "40001", constraint: "profiles_display_name_unique_idx" }), false);
  assert.equal(isNicknameConflict(new Error("boom")), false);
  assert.equal(isNicknameConflict(null), false);
});

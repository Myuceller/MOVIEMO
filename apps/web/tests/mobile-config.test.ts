import assert from "node:assert/strict";
import { test } from "node:test";
import { GET } from "../src/app/api/auth/mobile-config/route";

test("모바일은 HTTPS 프로젝트 주소와 공개 키만 받으며 설정 오류에 비밀값을 표시하지 않는다", async context => {
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  context.after(() => {
    if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    if (originalKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = originalKey;
  });

  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.supabase.co/path?debug=1";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
  const response = GET();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { url: "https://fixture.supabase.co", key: "sb_publishable_test" });

  for (const [url, key] of [
    ["https://fixture.supabase.co", "sb_secret_test"],
    ["http://fixture.supabase.co", "sb_publishable_test"],
    ["https://test:private@fixture.supabase.co", "sb_publishable_test"],
  ]) {
    process.env.NEXT_PUBLIC_SUPABASE_URL = url;
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = key;
    const invalid = GET();
    assert.equal(invalid.status, 503);
    assert.deepEqual(await invalid.json(), { error: { code: "AUTH_NOT_CONFIGURED" } });
  }
});

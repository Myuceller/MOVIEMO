import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { checkLaunchDatabase, checkLaunchEnvironment } from "../scripts/launch-check";
import { webDirectory } from "../scripts/workspace-paths";
import type { DatabasePool } from "../src/server/db/pool";
import { createCleanupDatabase } from "./cleanup-database";

const releaseEnv = {
  NEXT_PUBLIC_SUPABASE_URL: "https://cinema.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_public",
  SUPABASE_SECRET_KEY: "sb_secret_private",
  DATABASE_URL: "postgresql://postgres.cinema:hidden-password@aws-0.example.pooler.supabase.com/postgres",
  TMDB_READ_ACCESS_TOKEN: "movie-secret",
  POLICY_OPERATOR_NAME: "테스트 운영자",
  POLICY_CONTACT_EMAIL: "operator@example.org",
  KAKAO_APP_ID: "54321",
  KAKAO_ADMIN_KEY: "admin-secret",
  EXPO_PUBLIC_API_URL: "https://moviemo.app",
};

test("앱이 예전 운영 주소를 사용하면 경고하고 대표 주소를 직접 지정하면 그 값을 따른다", () => {
  const legacyOrigin = "https://moviemo-app.vercel.app";
  const appOnLegacyOrigin = { ...releaseEnv, EXPO_PUBLIC_API_URL: legacyOrigin };
  const mismatch = checkLaunchEnvironment(appOnLegacyOrigin);
  assert.deepEqual(mismatch.errors, []);
  assert.deepEqual(mismatch.warnings, ["앱 API와 대표 웹 주소가 다릅니다. 배포 대상을 확인하세요."]);

  const explicitOrigin = checkLaunchEnvironment({
    ...appOnLegacyOrigin,
    NEXT_PUBLIC_SITE_URL: legacyOrigin,
  });
  assert.deepEqual(explicitOrigin.warnings, []);
});

test("필수 설정과 카카오·통계·앱의 추가 확인 사항을 구분하고 실제 값은 적지 않는다", () => {
  const complete = checkLaunchEnvironment(releaseEnv);
  assert.deepEqual(complete.errors, []);
  assert.deepEqual(complete.warnings, []);
  const missing = checkLaunchEnvironment({
    ...releaseEnv, SUPABASE_SECRET_KEY: " ", POLICY_CONTACT_EMAIL: "invalid-email",
    KAKAO_APP_ID: "invalid", NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN: "phc_example", EXPO_PUBLIC_API_URL: "",
  });
  assert.equal(missing.errors.length, 2);
  assert.equal(missing.warnings.length, 3);
  const output = JSON.stringify(missing);
  assert.doesNotMatch(output, /hidden-password|invalid-email|테스트 운영자|movie-secret|phc_example|admin-secret/);
});

test("다른 Supabase 프로젝트, 앱의 개발 주소, 공개 변수의 서버 전용 키를 오류로 처리한다", () => {
  const mismatch = checkLaunchEnvironment({
    ...releaseEnv, DATABASE_URL: "postgresql://user:secret@db.other.supabase.co/postgres",
    EXPO_PUBLIC_API_URL: "http://localhost:3000", EXPO_PUBLIC_SUPABASE_URL: "https://other.supabase.co",
    EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_other", NEXT_PUBLIC_ALIAS: releaseEnv.TMDB_READ_ACCESS_TOKEN,
  });
  const output = mismatch.errors.join(" ");
  for (const marker of ["DATABASE_URL", "EXPO_PUBLIC_API_URL", "EXPO_PUBLIC_SUPABASE_URL", "공개 키", "서버 전용"]) {
    assert.ok(output.includes(marker));
  }
  assert.doesNotMatch(output, /secret|localhost|sb_publishable_other|other\.supabase/);
});

test("기본 명령은 DB에 접속하지 않고 잘못된 인수를 그대로 출력하지 않는다", () => {
  function run(...args: string[]) {
    return spawnSync(process.execPath, ["--conditions=react-server", "--import", "tsx", "scripts/launch-check.ts", ...args], {
      cwd: webDirectory,
      encoding: "utf8",
      env: { ...releaseEnv, NODE_ENV: "test" },
    });
  }
  const local = run();
  assert.equal(local.status, 0);
  assert.match(local.stdout, /DB에 연결하지 않았습니다/);
  assert.doesNotMatch(local.stdout + local.stderr, /hidden-password|sb_secret_private|operator@example/);
  const invalid = run("--database", "hidden-input");
  assert.equal(invalid.status, 1);
  assert.doesNotMatch(invalid.stdout + invalid.stderr, /hidden-input/);
});

test("DB 점검은 읽기 전용 트랜잭션에서 대기 건수만 집계하고 처리된 신고를 제외한다", async context => {
  const { db, pool } = await createCleanupDatabase(context);
  const empty = await checkLaunchDatabase(pool);
  assert.deepEqual(empty.errors, []);
  assert.deepEqual(empty.warnings, []);
  assert.equal(empty.checks.filter(line => line.includes("대기 0건")).length, 3);
  await db.exec(`
    INSERT INTO moviemo.profiles (user_id, display_name) VALUES ('author', '작성자'), ('reader', '독자');
    INSERT INTO moviemo.pending_account_cleanups VALUES (gen_random_uuid()), (gen_random_uuid());
    INSERT INTO moviemo.kakao_unlink_requests VALUES (gen_random_uuid());
    INSERT INTO moviemo.member_reports (reporter_id, target_user_id, target_type, target_id, reason, details)
      VALUES ('reader', 'author', 'profile', '', 'other', '비공개 신고 내용');
    INSERT INTO moviemo.member_reports (reporter_id, target_user_id, target_type, target_id, reason, status, decided_at)
      VALUES ('author', 'reader', 'profile', '', 'spam', 'dismissed', now());
  `);
  const statements: string[] = [];
  const recordingPool: DatabasePool = {
    async connect() {
      const client = await pool.connect();
      return {
        async query<Row extends Record<string, unknown>>(sql: string, values?: unknown[]) {
          statements.push(sql.trim());
          return client.query<Row>(sql, values);
        },
        release: () => client.release(),
      };
    },
  };
  const pending = await checkLaunchDatabase(recordingPool);
  assert.deepEqual(pending.warnings, ["탈퇴 정리 대기 2건", "신고 처리 대기 1건", "카카오 연결 해제 확인 대기 1건"]);
  assert.doesNotMatch(JSON.stringify(pending), /author|reader|비공개|독자|작성자/);
  assert.match(statements[1], /^SET TRANSACTION .*READ ONLY$/);
  assert.ok(statements.every(sql => /^(BEGIN|SET TRANSACTION|SELECT|COMMIT)\b/.test(sql)));
  assert.equal((await db.query("SELECT 1 FROM moviemo.member_reports")).rows.length, 2);
});

test("차단 마이그레이션 체크섬이 다르거나 카카오 이력이 없으면 대기 건수를 발표하지 않는다", async context => {
  const { db, pool } = await createCleanupDatabase(context);
  await db.exec("DELETE FROM moviemo.schema_migrations WHERE name = '0028_kakao_unlink_requests.sql'");
  const missing = await checkLaunchDatabase(pool);
  assert.match(missing.errors[0], /0028_kakao_unlink_requests/);
  assert.deepEqual(missing.checks, []);
  await db.exec("UPDATE moviemo.schema_migrations SET checksum = 'changed' WHERE name = '0026_member_blocks.sql'");
  const changed = await checkLaunchDatabase(pool);
  assert.match(changed.errors[0], /0026_member_blocks/);
  assert.deepEqual(changed.checks, []);
});

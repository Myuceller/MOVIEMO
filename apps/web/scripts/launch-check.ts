import { loadEnvConfig } from "@next/env";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { readPostHogConfig } from "../src/lib/analytics/policy";
import { productionSiteUrl } from "../src/lib/site-url";
import { findDatabaseSchemaProblem, loadMigrations } from "../src/server/db/migrate";
import { getDatabasePool, type DatabasePool } from "../src/server/db/pool";
import { inTransaction } from "../src/server/db/transaction";
import { migrationsDirectory, webDirectory } from "./workspace-paths";

type Environment = Record<string, string | undefined>;
interface LaunchReport {
  errors: string[];
  warnings: string[];
  checks: string[];
}

const requiredVariables = [
  "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY",
  "DATABASE_URL", "TMDB_READ_ACCESS_TOKEN", "POLICY_OPERATOR_NAME", "POLICY_CONTACT_EMAIL",
];
const serverSecrets = [
  "SUPABASE_SECRET_KEY", "KAKAO_ADMIN_KEY", "DATABASE_URL", "DATABASE_MIGRATION_URL",
  "TMDB_READ_ACCESS_TOKEN", "JUSTWATCH_PARTNER_TOKEN", "WATCHMODE_API_KEY",
];
const launchMigrations = [
  "0025_pending_account_cleanups.sql", "0026_member_blocks.sql",
  "0027_moderation.sql", "0028_kakao_unlink_requests.sql", "0029_list_discovery.sql",
];

function parseHttpsOrigin(value?: string) {
  if (!value) return;
  const url = URL.parse(value);
  if (url?.protocol === "https:" && url.hostname && !url.username && !url.password &&
      url.pathname === "/" && !url.search && !url.hash) {
    return url;
  }
}

function readDatabaseProjectId(databaseUrl: URL) {
  const directHost = /^db\.([a-z0-9-]+)\.supabase\.co$/.exec(databaseUrl.hostname);
  if (directHost) return directHost[1];
  if (databaseUrl.hostname.endsWith(".pooler.supabase.com")) {
    return /\.([a-z0-9-]+)$/.exec(databaseUrl.username)?.[1];
  }
}

function hasPublicSecret(env: Environment) {
  const secrets = new Set(serverSecrets.map(name => env[name]?.trim()).filter(Boolean));
  return Object.entries(env).some(([name, value]) => {
    const publicName = /^(NEXT_PUBLIC_|EXPO_PUBLIC_)(.+)$/.exec(name)?.[2];
    if (!publicName || !value?.trim()) return false;
    return serverSecrets.includes(publicName) || secrets.has(value.trim()) || value.trim().startsWith("sb_secret_");
  });
}

function checkDatabaseAddress(address: string, project: URL | undefined, report: LaunchReport) {
  const databaseUrl = URL.parse(address);
  if (!databaseUrl?.hostname || !["postgres:", "postgresql:"].includes(databaseUrl.protocol)) {
    report.errors.push("DATABASE_URL의 PostgreSQL 연결 주소를 확인하세요.");
    return;
  }
  const projectId = /^([a-z0-9-]+)\.supabase\.co$/.exec(project?.hostname ?? "")?.[1];
  const databaseId = readDatabaseProjectId(databaseUrl);
  if (!projectId || !databaseId) {
    report.warnings.push("DB와 인증 주소가 같은 프로젝트인지 직접 확인하세요.");
  } else if (projectId !== databaseId) {
    report.errors.push("DATABASE_URL과 NEXT_PUBLIC_SUPABASE_URL의 프로젝트가 다릅니다.");
  }
}

function checkMobileSettings(env: Environment, report: LaunchReport) {
  const site = parseHttpsOrigin(env.NEXT_PUBLIC_SITE_URL?.trim() || productionSiteUrl);
  const mobileApi = env.EXPO_PUBLIC_API_URL?.trim();
  const api = parseHttpsOrigin(mobileApi);
  if (!mobileApi) {
    report.warnings.push("EXPO_PUBLIC_API_URL이 없어 앱 빌드의 API 주소를 확인하지 못했습니다.");
  } else if (!api) {
    report.errors.push("앱 출시용 EXPO_PUBLIC_API_URL에 경로가 없는 HTTPS 주소를 입력하세요.");
  } else if (api.origin !== site?.origin) {
    report.warnings.push("앱 API와 대표 웹 주소가 다릅니다. 배포 대상을 확인하세요.");
  }
  const project = parseHttpsOrigin(env.NEXT_PUBLIC_SUPABASE_URL?.trim());
  const mobileProject = env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const mobileKey = env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (mobileProject && (!project || parseHttpsOrigin(mobileProject)?.origin !== project.origin)) {
    report.errors.push("EXPO_PUBLIC_SUPABASE_URL과 웹의 인증 주소가 다릅니다.");
  }
  if (mobileKey && mobileKey !== env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim()) {
    report.errors.push("앱과 웹의 Supabase 공개 키가 다릅니다.");
  }
}

export function checkLaunchEnvironment(env: Environment): LaunchReport {
  const report: LaunchReport = { errors: [], warnings: [], checks: [] };
  const { errors, warnings, checks } = report;
  for (const name of requiredVariables) {
    if (!env[name]?.trim()) errors.push(`${name} 입력이 필요합니다.`);
  }
  if (hasPublicSecret(env)) errors.push("NEXT_PUBLIC_ 또는 EXPO_PUBLIC_ 설정에 서버 전용 값이 있습니다.");

  const project = parseHttpsOrigin(env.NEXT_PUBLIC_SUPABASE_URL?.trim());
  const publicKey = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (env.NEXT_PUBLIC_SUPABASE_URL?.trim() && (!project || project.port)) {
    errors.push("NEXT_PUBLIC_SUPABASE_URL에 HTTPS 프로젝트 주소만 입력하세요.");
  }
  if (publicKey && !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(publicKey)) {
    errors.push("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY에 공개용 키를 입력하세요.");
  }
  if (env.SUPABASE_SECRET_KEY?.trim().startsWith("sb_publishable_")) {
    errors.push("SUPABASE_SECRET_KEY에 서버용 키가 필요합니다.");
  }
  const dbAddress = env.DATABASE_URL?.trim();
  if (dbAddress) checkDatabaseAddress(dbAddress, project, report);
  if (/^Bearer\s/i.test(env.TMDB_READ_ACCESS_TOKEN?.trim() ?? "")) {
    errors.push("TMDB_READ_ACCESS_TOKEN에는 Bearer 접두사를 제외한 토큰만 입력하세요.");
  }
  const contactEmail = env.POLICY_CONTACT_EMAIL?.trim();
  if (contactEmail && !z.email().safeParse(contactEmail).success) errors.push("POLICY_CONTACT_EMAIL 형식을 확인하세요.");
  const site = env.NEXT_PUBLIC_SITE_URL?.trim();
  if (site && !parseHttpsOrigin(site)) errors.push("NEXT_PUBLIC_SITE_URL은 경로가 없는 HTTPS 주소여야 합니다.");
  if (!errors.length) checks.push("웹 필수 설정의 입력 여부와 주소 형식을 확인했습니다.");

  if (!env.KAKAO_ADMIN_KEY?.trim() || !/^[1-9]\d{0,19}$/.test(env.KAKAO_APP_ID?.trim() ?? "")) {
    warnings.push("카카오 로그인 제공 시 직접 탈퇴와 연결 해제 알림에 KAKAO_ADMIN_KEY, KAKAO_APP_ID가 필요합니다.");
  }
  const token = env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN?.trim();
  const host = env.NEXT_PUBLIC_POSTHOG_HOST?.trim();
  if ((token || host) && !readPostHogConfig(token, host)) {
    warnings.push("선택 통계의 NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN과 NEXT_PUBLIC_POSTHOG_HOST를 함께 확인하세요.");
  } else if (host === "https://eu.i.posthog.com") {
    warnings.push("PostHog 리전이 현재 미국으로 안내된 개인정보 처리방침과 다릅니다.");
  }
  checkMobileSettings(env, report);
  return report;
}

interface PendingCounts {
  cleanups: number;
  reports: number;
  unlinks: number;
}

export async function checkLaunchDatabase(pool: DatabasePool): Promise<LaunchReport> {
  const migrations = await loadMigrations(migrationsDirectory);
  const report: LaunchReport = { errors: [], warnings: [], checks: [] };
  const missingFile = launchMigrations.find(name => !migrations.some(migration => migration.name === name));
  if (missingFile) {
    report.errors.push(`출시 마이그레이션 파일이 없습니다. ${missingFile}`);
    return report;
  }
  return inTransaction(pool, async client => {
    await client.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
    const problem = await findDatabaseSchemaProblem(client, migrations, "allow-newer");
    if (problem) {
      report.errors.push(problem);
      return report;
    }
    // RLS로 일부 행만 보이는 계정에서는 대기 건수를 0건으로 잘못 표시할 수 있다.
    const { rows: [access] } = await client.query<{ canReadAll: boolean }>(`
      SELECT to_regprocedure('moviemo.members_blocked(text,text)') IS NOT NULL
        AND to_regclass('moviemo.member_blocks') IS NOT NULL
        AND NOT row_security_active('moviemo.pending_account_cleanups'::regclass)
        AND NOT row_security_active('moviemo.member_reports'::regclass)
        AND NOT row_security_active('moviemo.kakao_unlink_requests'::regclass)
        AND NOT row_security_active('moviemo.list_publications'::regclass)
        AND NOT row_security_active('moviemo.list_bookmarks'::regclass) AS "canReadAll"`);
    if (!access.canReadAll) {
      report.errors.push("차단 함수·테이블, 대기 목록과 발견 리스트 조회 권한을 확인하세요.");
      return report;
    }
    const { rows: [counts] } = await client.query<PendingCounts>(`
      SELECT
        (SELECT count(*)::int FROM moviemo.pending_account_cleanups) AS cleanups,
        (SELECT count(*)::int FROM moviemo.member_reports WHERE status = 'pending') AS reports,
        (SELECT count(*)::int FROM moviemo.kakao_unlink_requests) AS unlinks`);
    report.checks.push("기본 테이블과 0025부터 0029까지의 마이그레이션 이력·체크섬을 확인했습니다.");
    const queues = [
      ["탈퇴 정리", counts.cleanups], ["신고 처리", counts.reports], ["카카오 연결 해제 확인", counts.unlinks],
    ] as const;
    for (const [name, count] of queues) {
      const messages = count > 0 ? report.warnings : report.checks;
      messages.push(`${name} 대기 ${count}건`);
    }
    return report;
  });
}

function printReport(report: LaunchReport) {
  for (const check of report.checks) console.log("[확인]", check);
  for (const warning of report.warnings) console.warn("[검토]", warning);
  for (const error of report.errors) console.error("[오류]", error);
  if (report.errors.length) process.exitCode = 1;
}

async function main(args: string[]) {
  const usage = "npm run launch:check 또는 npm run launch:check -- --database (조회 전용)";
  if (args.length === 1 && args[0] === "--help") {
    console.log(usage);
    return;
  }
  if (args.length > 1 || (args.length === 1 && args[0] !== "--database")) {
    console.error(usage);
    process.exitCode = 1;
    return;
  }
  loadEnvConfig(webDirectory, process.env.NODE_ENV !== "production", { info() {}, error() {} });
  const environment = checkLaunchEnvironment(process.env);
  printReport(environment);
  if (args.length === 0 || environment.errors.length) {
    console.log("[생략] DB에 연결하지 않았습니다.");
    return;
  }
  const pool = getDatabasePool();
  try {
    printReport(await checkLaunchDatabase(pool));
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(() => {
    console.error("출시 점검을 완료하지 못했습니다. 환경변수, DB 연결·조회 권한과 마이그레이션 파일을 확인하세요.");
    process.exitCode = 1;
  });
}

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { AuthClient, type GoTrueClientOptions } from "@supabase/supabase-js";
import ts from "typescript";
import { getSupabaseSessionStorageKey } from "../src/lib/supabase/config";

const publishableKey = "sb_publishable_test";
const filename = new URL("../src/lib/supabase/client.ts", import.meta.url);
const browserModule = ts.transpileModule(readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});

// Isolate each page's singleton from react-server. Keep the SDK's real request and session handling.
function loadBrowserClient(pathname: string) {
  const requests: Request[] = [];
  class TestAuthClient extends AuthClient {
    constructor(readonly clientOptions: GoTrueClientOptions) {
      super({
        ...clientOptions,
        skipAutoInitialize: true,
        fetch: async (input, init) => {
          requests.push(new Request(input, init));
          return Response.json({
            access_token: "test-access",
            refresh_token: "test-refresh",
            expires_in: 3600,
            token_type: "bearer",
            user: { id: "viewer" },
          });
        },
      });
    }
  }
  const initializedClients: InstanceType<typeof AuthClient>[] = [];
  const dependencies: Record<string, unknown> = {
    "client-only": {},
    "./auth-ready": { notifyAuthReady: (auth: InstanceType<typeof AuthClient>) => initializedClients.push(auth) },
    "@supabase/supabase-js": { AuthClient: TestAuthClient },
    "./config": {
      getSupabaseConfig: () => ({ url: "https://sample.invalid/project", key: publishableKey }),
      getSupabaseSessionStorageKey,
    },
  };
  const browserExports = {} as typeof import("../src/lib/supabase/client");
  runInNewContext(browserModule.outputText, {
    exports: browserExports,
    require: (specifier: string) => dependencies[specifier],
    window: { location: { pathname } },
    URL,
  });
  const { getSupabaseClient } = browserExports;
  const client = getSupabaseClient();
  assert.equal(getSupabaseClient(), client);
  assert.ok(client.auth instanceof TestAuthClient);
  assert.deepEqual(initializedClients, [client.auth]);
  return { auth: client.auth, requests };
}

test("브라우저 로그인은 프로젝트 인증 주소와 공개 키를 사용하고 같은 세션을 유지한다", async () => {
  const { auth, requests } = loadBrowserClient("/login");
  const { error } = await auth.signInWithPassword({
    email: "viewer@example.test",
    password: "test-password",
  });
  assert.equal(error, null);
  assert.equal(requests.length, 1);
  const [request] = requests;
  assert.equal(request.url, "https://sample.invalid/project/auth/v1/token?grant_type=password");
  assert.equal(request.headers.get("apikey"), publishableKey);
  assert.equal(request.headers.get("authorization"), `Bearer ${publishableKey}`);
  assert.equal((await auth.getSession()).data.session?.user.id, "viewer");
  assert.equal(auth.clientOptions.storageKey, "sb-sample-auth-token");
  assert.equal(auth.clientOptions.persistSession, true);
  assert.equal(auth.clientOptions.autoRefreshToken, true);
});

test("PKCE 콜백과 비밀번호 재설정 화면은 앱에서 직접 코드를 교환한다", () => {
  for (const pathname of ["/auth/callback", "/auth/reset-password", "/app", "/login"]) {
    const { auth } = loadBrowserClient(pathname);
    assert.equal(auth.clientOptions.flowType, "pkce");
    const detectSession = pathname === "/app" || pathname === "/login";
    assert.equal(auth.clientOptions.detectSessionInUrl, detectSession, pathname);
  }
});

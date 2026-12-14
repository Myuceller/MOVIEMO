import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { requireDeletedAuthUser } from "../src/server/account-cleanup/auth";
import { createAuthenticator } from "../src/server/auth/authenticate";
import { ApiError } from "../src/server/http/errors";

const userId = "2e5f619f-8561-4b6d-a32d-c7f529d93b84";

function verifyAccount(status: number, body: object) {
  const client = createClient("https://auth-test.invalid", "test-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        const request = new Request(input, init);
        assert.equal(request.method, "GET");
        assert.equal(new URL(request.url).pathname, `/auth/v1/admin/users/${userId}`);
        return Response.json(body, { status, headers: { "X-Supabase-Api-Version": "2024-01-01" } });
      },
    },
  });
  return requireDeletedAuthUser(client.auth.admin, userId);
}

test("정확한 탈퇴 계정의 Auth 응답만 데이터 정리를 허용한다", async () => {
  await verifyAccount(404, { code: "user_not_found" });
  await verifyAccount(200, { id: userId, deleted_at: "2026-12-08T00:00:00Z" });
  await assert.rejects(verifyAccount(200, { id: userId }));
  await assert.rejects(verifyAccount(200, { id: "different-user", deleted_at: "2026-12-08T00:00:00Z" }));
  await assert.rejects(verifyAccount(404, { message: "Route not found" }));
  await assert.rejects(verifyAccount(403, { code: "not_admin" }));
  await assert.rejects(verifyAccount(503, { code: "user_not_found" }));
});

test("Auth에 삭제 시각이 남은 사용자의 이전 토큰으로 앱 데이터에 접근할 수 없다", async () => {
  const authenticate = createAuthenticator(() => ({
    async getUser() {
      return {
        data: {
          user: {
            id: userId,
            deleted_at: "2026-12-08T00:00:00Z",
            created_at: "2026-01-01T00:00:00Z",
            aud: "authenticated",
            user_metadata: {},
            app_metadata: {},
          },
        },
        error: null,
      };
    },
  }));
  const request = new Request("https://app.invalid/api/archive", {
    headers: { authorization: "Bearer previous-session" },
  });
  await assert.rejects(authenticate(request), (error) => error instanceof ApiError && error.status === 401);
});

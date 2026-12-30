import "server-only";
import type { MOBILE_APP_ID } from "@moviemo/types";
import type { User } from "@supabase/supabase-js";
import { createRemoteJWKSet, importPKCS8, jwtVerify, SignJWT } from "jose";
import { z } from "zod";
import { ApiError } from "@/server/http/errors";

const APPLE_ISSUER = "https://appleid.apple.com";
// 번들 ID 필드가 없던 기존 앱이 발급한 코드도 같은 앱 ID로 검증하고 폐기한다.
const LEGACY_BUNDLE_ID = "com.myuceller.scenelog";
type AppleClientId = typeof MOBILE_APP_ID | typeof LEGACY_BUNDLE_ID;
const applePublicKeys = createRemoteJWKSet(new URL("/auth/keys", APPLE_ISSUER));
const appleTokens = z.object({
  id_token: z.string().min(1),
  refresh_token: z.string().min(1),
});

async function createAppleClientSecret(clientId: AppleClientId) {
  const teamId = process.env.APPLE_TEAM_ID?.trim();
  const keyId = process.env.APPLE_KEY_ID?.trim();
  const privateKey = process.env.APPLE_PRIVATE_KEY?.trim().replace(/\\n/g, "\n");
  if (!teamId || !keyId || !privateKey) {
    throw new ApiError(503, "APPLE_UNLINK_UNAVAILABLE", "현재 Apple 연결을 자동으로 해제할 수 없어요.");
  }
  const signingKey = await importPKCS8(privateKey, "ES256");
  return new SignJWT()
    .setProtectedHeader({ alg: "ES256", kid: keyId })
    .setIssuer(teamId)
    .setSubject(clientId)
    .setAudience(APPLE_ISSUER)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(signingKey);
}

async function postAppleForm(
  endpoint: "token" | "revoke",
  credentials: { clientId: AppleClientId; clientSecret: string },
  fields: Record<string, string>,
) {
  const { clientId, clientSecret } = credentials;
  const response = await fetch(`${APPLE_ISSUER}/auth/${endpoint}`, {
    method: "POST",
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...fields }),
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (response.status !== 200) throw new Error("Apple request failed");
  return response;
}

function appleAccountMismatch() {
  return new ApiError(409, "APPLE_ACCOUNT_MISMATCH", "무비모에 연결한 Apple 계정으로 다시 인증해 주세요.");
}

export async function unlinkAppleAccount(
  user: User,
  authorizationCode: string,
  clientId: AppleClientId = LEGACY_BUNDLE_ID,
) {
  // 이메일이나 수정 가능한 프로필 정보 대신 Supabase Auth가 확인한 Apple 식별자를 대조한다.
  const identities = user.identities?.filter(identity => identity.provider === "apple") ?? [];
  const identity = identities[0];
  if (identities.length !== 1 || identity.user_id !== user.id || !identity.id) throw appleAccountMismatch();

  try {
    const credentials = { clientId, clientSecret: await createAppleClientSecret(clientId) };
    const response = await postAppleForm("token", credentials, {
      grant_type: "authorization_code",
      code: authorizationCode,
    });
    const tokens = appleTokens.parse(await response.json());
    const { payload } = await jwtVerify(tokens.id_token, applePublicKeys, {
      algorithms: ["RS256"],
      issuer: APPLE_ISSUER,
      audience: clientId,
      requiredClaims: ["exp", "iat", "sub"],
    });
    if (payload.sub !== identity.id) throw appleAccountMismatch();

    await postAppleForm("revoke", credentials, {
      token: tokens.refresh_token,
      token_type_hint: "refresh_token",
    });
  } catch (error) {
    if (error instanceof ApiError) throw error;
    // Apple 응답이나 키·토큰 검증 오류를 로그와 클라이언트에 노출하지 않는다.
    throw new ApiError(503, "APPLE_UNLINK_FAILED", "Apple 연결 해제를 확인하지 못해 탈퇴를 중단했어요. 다시 인증해 주세요.");
  }
}

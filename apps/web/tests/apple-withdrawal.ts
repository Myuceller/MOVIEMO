import assert from "node:assert/strict";
import { exportJWK, exportPKCS8, generateKeyPair, jwtVerify, SignJWT } from "jose";

const issuer = "https://appleid.apple.com";
const clientId = "com.myuceller.moviemo";
export const appleSubject = "test-apple-user";
export const appleAuthorizationCode = "one-time-code";

export async function createAppleServer() {
  const clientKey = await generateKeyPair("ES256", { extractable: true });
  const appleKey = await generateKeyPair("RS256");
  const state = {
    subject: appleSubject,
    clientId,
    audience: clientId,
    issuer,
    expiresIn: "5m",
    signingKey: appleKey.privateKey,
    tokenStatus: 200,
    revokeStatus: 200,
  };
  const environment = {
    APPLE_TEAM_ID: "test-team",
    APPLE_KEY_ID: "test-key",
    APPLE_PRIVATE_KEY: (await exportPKCS8(clientKey.privateKey)).replace(/\n/g, "\\n"),
  };
  async function respond(request: Request) {
    const path = new URL(request.url).pathname;
    if (path === "/auth/keys") {
      assert.equal(request.method, "GET");
      const publicKey = await exportJWK(appleKey.publicKey);
      return Response.json({ keys: [{ ...publicKey, kid: "test-apple-key", alg: "RS256" }] });
    }

    assert.equal(request.method, "POST");
    assert.equal(request.redirect, "error");
    assert.equal(request.cache, "no-store");
    const form = new URLSearchParams(await request.text());
    assert.equal(form.get("client_id"), state.clientId);
    const { payload, protectedHeader } = await jwtVerify(form.get("client_secret") ?? "", clientKey.publicKey, {
      algorithms: ["ES256"],
      audience: issuer,
      subject: state.clientId,
      issuer: environment.APPLE_TEAM_ID,
    });
    assert.equal(protectedHeader.kid, environment.APPLE_KEY_ID);
    assert.ok(payload.exp && payload.iat && payload.exp - Math.floor(Date.now() / 1000) <= 300);

    if (path === "/auth/token") {
      assert.equal(form.get("code"), appleAuthorizationCode);
      assert.equal(form.get("grant_type"), "authorization_code");
      if (state.tokenStatus !== 200) return Response.json({ error: "private-error" }, { status: state.tokenStatus });
      const idToken = await new SignJWT()
        .setProtectedHeader({ alg: "RS256", kid: "test-apple-key" })
        .setIssuer(state.issuer)
        .setAudience(state.audience)
        .setSubject(state.subject)
        .setIssuedAt()
        .setExpirationTime(state.expiresIn)
        .sign(state.signingKey);
      return Response.json({ id_token: idToken, refresh_token: "private-refresh-token" });
    }
    assert.equal(path, "/auth/revoke");
    assert.equal(form.get("token"), "private-refresh-token");
    assert.equal(form.get("token_type_hint"), "refresh_token");
    return new Response(null, { status: state.revokeStatus });
  }
  return { state, environment, respond };
}

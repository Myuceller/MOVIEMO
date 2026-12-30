import { MOBILE_APP_ID, MOBILE_AUTH_CALLBACK } from "@moviemo/types";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { test } from "node:test";
import { URL } from "node:url";

const expoCli = createRequire(import.meta.url).resolve("expo/bin/cli");

for (const enabled of [false, true]) {
  test(`Apple 로그인 ${enabled ? "사용" : "미사용"} 빌드의 iOS 서명 권한이 설정과 일치한다`, () => {
    // 설치된 Expo 플러그인이 기본값을 바꿀 수 있어 최종 네이티브 설정까지 확인한다.
    const output = execFileSync(process.execPath, [expoCli, "config", "--type", "introspect", "--json"], {
      cwd: new URL("../", import.meta.url),
      encoding: "utf8",
      env: { ...process.env, EXPO_NO_DOTENV: "1", EXPO_NO_TELEMETRY: "1", EXPO_PUBLIC_APPLE_SIGN_IN: String(enabled) },
    });
    const config = JSON.parse(output);
    assert.equal(config.name, "무비모");
    assert.equal(config.slug, "moviemo");
    assert.equal(MOBILE_APP_ID, "com.myuceller.moviemo");
    assert.equal(config.ios.bundleIdentifier, MOBILE_APP_ID);
    assert.equal(config.android.package, MOBILE_APP_ID);
    assert.equal(config.scheme, MOBILE_APP_ID);
    assert.equal(config.scheme + "://auth/callback", MOBILE_AUTH_CALLBACK);
    assert.equal(config.ios.usesAppleSignIn, enabled);
    const entitlements = config._internal.modResults.ios.entitlements;
    assert.deepEqual(entitlements["com.apple.developer.applesignin"], enabled ? ["Default"] : undefined);
    const infoPlist = config._internal.modResults.ios.infoPlist;
    assert.equal(infoPlist.NSMicrophoneUsageDescription, undefined);
    assert.ok(!infoPlist.UIBackgroundModes?.includes("audio"));
    assert.ok(config.android.blockedPermissions.includes("android.permission.RECORD_AUDIO"));
  });
}

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, URL } from "node:url";
import { test } from "node:test";

const expoCli = createRequire(import.meta.url).resolve("expo/bin/cli");
const webClientId = "123-web.apps.googleusercontent.com";
const iosClientId = "123-ios.apps.googleusercontent.com";
const kakaoAppKey = "0123456789abcdef0123456789abcdef";

for (const enabled of [true, false]) {
  test(`Google·카카오 앱 설정 ${enabled ? "사용" : "미사용"} 시 기기별 복귀 주소와 기존 웹 경로를 보존한다`, context => {
    // Expo가 개발자의 기존 AndroidManifest.xml에 남은 복귀 주소를 다시 읽지 않도록 분리한다.
    const mobileRoot = fileURLToPath(new URL("../", import.meta.url));
    const project = mkdtempSync(join(mobileRoot, ".social-config-"));
    context.after(() => rmSync(project, { recursive: true, force: true }));
    for (const file of ["app.json", "app.config.ts", "package.json"]) {
      copyFileSync(join(mobileRoot, file), join(project, file));
    }
    const output = execFileSync(process.execPath, [expoCli, "config", "--type", "introspect", "--json"], {
      cwd: project,
      encoding: "utf8",
      env: {
        ...process.env,
        EXPO_NO_DOTENV: "1",
        EXPO_NO_TELEMETRY: "1",
        EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: enabled ? webClientId : "",
        EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: enabled ? iosClientId : "",
        EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY: enabled ? kakaoAppKey : "",
      },
    });
    const config = JSON.parse(output);
    const { ios, android } = config._internal.modResults;
    const urls: { CFBundleURLSchemes: string[] }[] = ios.infoPlist.CFBundleURLTypes;
    const schemes = urls.flatMap(url => url.CFBundleURLSchemes);
    assert.ok(schemes.includes("com.myuceller.moviemo"));
    assert.ok(!schemes.includes("com.myuceller.scenelog"));
    assert.equal(schemes.includes("com.googleusercontent.apps.123-ios"), enabled);
    assert.equal(schemes.includes("kakao" + kakaoAppKey), enabled);
    const activities = android.manifest.manifest.application[0].activity;
    const mainActivity = activities.find((activity: { $: Record<string, string> }) =>
      activity.$["android:name"] === ".MainActivity");
    const filters: { data?: { $: Record<string, string> }[] }[] = mainActivity["intent-filter"];
    const androidSchemes = filters.flatMap(filter => filter.data?.map(data => data.$["android:scheme"]) ?? []);
    assert.ok(androidSchemes.includes("com.myuceller.moviemo"));
    assert.ok(!androidSchemes.includes("com.myuceller.scenelog"));
    const callback = activities.find((activity: { $: Record<string, string> }) =>
      activity.$["android:name"] === "com.kakao.sdk.auth.AuthCodeHandlerActivity");
    assert.equal(Boolean(callback), enabled);
    if (enabled) {
      assert.deepEqual(config.extra.socialLogin, { webClientId, iosClientId, kakaoAppKey });
      assert.deepEqual(callback["intent-filter"][0].data[0].$, {
        "android:host": "oauth",
        "android:scheme": "kakao" + kakaoAppKey,
      });
    }
  });
}

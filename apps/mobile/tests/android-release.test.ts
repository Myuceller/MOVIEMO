import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { getConfig } from "expo/config";

test("Android 릴리스에서 홈 화면 GL 뷰 생성자와 네이티브 렌더링 콜백을 보존한다", () => {
  const mobileRoot = fileURLToPath(new URL("../", import.meta.url));
  const { exp } = getConfig(mobileRoot);
  const buildProperties = exp.plugins?.find(plugin => Array.isArray(plugin) && plugin[0] === "expo-build-properties");
  assert.ok(Array.isArray(buildProperties));
  const rules = buildProperties[1]?.android?.extraProguardRules;
  assert.ok(typeof rules === "string");
  const normalizedRules = rules.replace(/\s+/g, " ");
  assert.ok(normalizedRules.includes(
    "-keep class expo.modules.gl.GLView { public <init>(android.content.Context, expo.modules.kotlin.AppContext);",
  ));
  assert.ok(normalizedRules.includes("-keepclassmembers class expo.modules.gl.GLContext { public void flush();"));
});

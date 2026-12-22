import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import {
  appearanceInitializationScript,
  appearanceStorageKey,
  parseAppearanceMode,
} from "../src/lib/appearance";

test("화면 모드는 라이트, 다크, 시스템 세 가지 값만 허용한다", () => {
  assert.equal(parseAppearanceMode("light"), "light");
  assert.equal(parseAppearanceMode("dark"), "dark");
  assert.equal(parseAppearanceMode("system"), "system");
  assert.equal(parseAppearanceMode(null), "system");
  assert.equal(parseAppearanceMode("unknown"), "system");
});

test("첫 화면이 그려지기 전에 저장된 화면 모드를 적용한다", () => {
  for (const savedAppearance of ["dark", "light", "system", "invalid", null]) {
    const document = { documentElement: { dataset: { theme: "system" } } };
    let requestedKey: string | undefined;
    const localStorage = {
      getItem(key: string) {
        requestedKey = key;
        return savedAppearance;
      },
    };
    runInNewContext(appearanceInitializationScript, { document, localStorage });
    assert.equal(requestedKey, appearanceStorageKey);
    assert.equal(document.documentElement.dataset.theme, parseAppearanceMode(savedAppearance));
  }
});

test("브라우저 저장소에 접근할 수 없어도 시스템 화면 모드를 사용할 수 있다", () => {
  const document = { documentElement: { dataset: { theme: "system" } } };
  const localStorage = { getItem() { throw new Error("Storage is unavailable"); } };
  runInNewContext(appearanceInitializationScript, { document, localStorage });
  assert.equal(document.documentElement.dataset.theme, "system");
});

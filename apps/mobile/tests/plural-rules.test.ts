import assert from "node:assert/strict";
import { test } from "node:test";
import { getTranslator } from "@moviemo/i18n";

test("기기에 Intl.PluralRules가 없어도 앱 시작 후 영어 영화 단수와 복수가 표시된다", async () => {
  const originalLocale = Object.getOwnPropertyDescriptor(Intl, "Locale");
  const original = Object.getOwnPropertyDescriptor(Intl, "PluralRules");
  try {
    Reflect.deleteProperty(Intl, "Locale");
    Reflect.deleteProperty(Intl, "PluralRules");
    await import("../src/intl");
    const t = getTranslator("en");
    assert.equal(t("{count}편", { count: 1 }), "1 movie");
    assert.equal(t("{count}편", { count: 5 }), "5 movies");
    assert.equal(new Intl.PluralRules("ko").select(1), "other");
  } finally {
    if (originalLocale) Object.defineProperty(Intl, "Locale", originalLocale);
    if (original) Object.defineProperty(Intl, "PluralRules", original);
  }
});

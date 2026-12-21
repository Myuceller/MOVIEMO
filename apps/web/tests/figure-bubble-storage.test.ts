import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import {
  getFigureBubbleStorageKeys,
  getFigureSpeechSignature,
  readFigureBubbleSeen,
  removeLegacyFigureBubbleSeen,
  saveFigureBubbleSeen,
} from "../src/lib/figure-bubble-storage";

function mockBrowserStorage(context: TestContext) {
  const storedValues = new Map<string, string>();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      localStorage: {
        getItem(key: string) { return storedValues.get(key) ?? null; },
        setItem(key: string, value: string) { storedValues.set(key, value); },
        removeItem(key: string) { storedValues.delete(key); },
      },
    },
  });
  context.after(() => {
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
  });
  return storedValues;
}

test("두 계정과 비로그인 상태에서 말풍선 열람 기록을 독립적으로 저장한다", context => {
  mockBrowserStorage(context);
  const guestKeys = getFigureBubbleStorageKeys(null);
  const accountAKeys = getFigureBubbleStorageKeys("account-a");
  const accountBKeys = getFigureBubbleStorageKeys("guest");

  saveFigureBubbleSeen(accountAKeys.speech, "account-a-signature");
  saveFigureBubbleSeen(accountAKeys.thought, "2026-12-18");
  for (const keys of [guestKeys, accountBKeys]) {
    assert.equal(readFigureBubbleSeen(keys.speech), "");
    assert.equal(readFigureBubbleSeen(keys.thought), "");
  }

  saveFigureBubbleSeen(guestKeys.speech, "guest-signature");
  saveFigureBubbleSeen(guestKeys.thought, "2026-12-19");
  saveFigureBubbleSeen(accountBKeys.speech, "account-b-signature");
  saveFigureBubbleSeen(accountBKeys.thought, "2026-12-20");

  assert.equal(readFigureBubbleSeen(accountAKeys.speech), "account-a-signature");
  assert.equal(readFigureBubbleSeen(accountAKeys.thought), "2026-12-18");
  assert.equal(readFigureBubbleSeen(guestKeys.speech), "guest-signature");
  assert.equal(readFigureBubbleSeen(guestKeys.thought), "2026-12-19");
  assert.equal(readFigureBubbleSeen(accountBKeys.speech), "account-b-signature");
  assert.equal(readFigureBubbleSeen(accountBKeys.thought), "2026-12-20");
});

test("기존 계정의 열람 기록을 보존하며 새 기록을 우선한다", context => {
  const storedValues = mockBrowserStorage(context);
  const { speech } = getFigureBubbleStorageKeys("account-a");
  storedValues.set("scenelog.figure-speech-seen:account:account-a", "old");
  assert.equal(readFigureBubbleSeen(speech), "old");
  assert.equal(readFigureBubbleSeen(getFigureBubbleStorageKeys(null).speech), "");
  saveFigureBubbleSeen(speech, "new");
  assert.equal(storedValues.get("moviemo.figure-speech-seen:account:account-a"), "new");
  assert.equal(readFigureBubbleSeen(speech), "new");
});

test("기존 공용 키를 삭제할 때 그 값을 계정에 옮기거나 다른 저장 데이터를 지우지 않는다", context => {
  const storedValues = mockBrowserStorage(context);
  const accountKeys = getFigureBubbleStorageKeys("account-a");
  const guestKeys = getFigureBubbleStorageKeys(null);
  storedValues.set("scenelog.figure-speech-seen", "2편을 더 평가하면 취향을 알려줄게요");
  storedValues.set("scenelog.figure-thought-seen", "2026-12-18");
  storedValues.set("other-preferences", "enabled");
  saveFigureBubbleSeen(guestKeys.speech, "existing-guest-signature");

  removeLegacyFigureBubbleSeen();

  assert.equal(storedValues.has("scenelog.figure-speech-seen"), false);
  assert.equal(storedValues.has("scenelog.figure-thought-seen"), false);
  assert.equal(readFigureBubbleSeen(accountKeys.speech), "");
  assert.equal(readFigureBubbleSeen(accountKeys.thought), "");
  assert.equal(readFigureBubbleSeen(guestKeys.speech), "existing-guest-signature");
  assert.equal(storedValues.get("other-preferences"), "enabled");
});

test("말풍선 문구 원문 없는 서명은 같은 내용에는 일정하고 문구나 카드 수가 변하면 바뀐다", context => {
  const storedValues = mockBrowserStorage(context);
  const speechText = "2편을 더 평가하면 취향을 알려줄게요";
  const signature = getFigureSpeechSignature(0, speechText);

  assert.equal(signature, getFigureSpeechSignature(0, speechText));
  assert.notEqual(signature, getFigureSpeechSignature(0, "1편을 더 평가하면 취향을 알려줄게요"));
  assert.notEqual(signature, getFigureSpeechSignature(1, speechText));

  const { speech } = getFigureBubbleStorageKeys("account-a");
  saveFigureBubbleSeen(speech, signature);
  assert.equal(storedValues.get(speech), signature);
  assert.equal(signature.includes(speechText), false);
});

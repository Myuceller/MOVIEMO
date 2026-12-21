import { legacyStorageKey, readStoredValue } from "./browser-storage";

const SPEECH_SEEN_KEY = "moviemo.figure-speech-seen";
const THOUGHT_SEEN_KEY = "moviemo.figure-thought-seen";
const FNV1A_OFFSET_BASIS = 2166136261;
const FNV1A_PRIME = 16777619;

export function getFigureBubbleStorageKeys(userId: string | null) {
  const accountScope = userId === null ? "guest" : `account:${encodeURIComponent(userId)}`;
  return {
    speech: `${SPEECH_SEEN_KEY}:${accountScope}`,
    thought: `${THOUGHT_SEEN_KEY}:${accountScope}`,
  };
}

/** 문구가 바뀌면 다시 보여주되 개인 기록 진행 상황을 문장으로 저장하지 않는다. */
export function getFigureSpeechSignature(cardCount: number, speechText = ""): string {
  const content = `${cardCount}:${speechText}`;
  let contentHash = FNV1A_OFFSET_BASIS;
  for (let index = 0; index < content.length; index++) {
    contentHash = Math.imul(contentHash ^ content.charCodeAt(index), FNV1A_PRIME);
  }
  return (contentHash >>> 0).toString(16);
}

export function readFigureBubbleSeen(key: string): string {
  try {
    return readStoredValue(window.localStorage, key) ?? "";
  } catch {
    return "";
  }
}

export function saveFigureBubbleSeen(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // 저장할 수 없으면 다음에 한 번 더 뜬다.
  }
}

export function removeLegacyFigureBubbleSeen() {
  try {
    // 어느 계정의 기록인지 알 수 없어 새 계정별 키로 옮기지 않는다.
    window.localStorage.removeItem(legacyStorageKey(SPEECH_SEEN_KEY));
    window.localStorage.removeItem(legacyStorageKey(THOUGHT_SEEN_KEY));
  } catch {
    // 저장소에 접근할 수 없는 경우에는 정리도 할 수 없다.
  }
}

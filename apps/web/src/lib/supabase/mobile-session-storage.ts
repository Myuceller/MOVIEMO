import { getSceneLogBridge } from "../native-webview";

type StorageOperation = "encrypt" | "decrypt";
type TransformValue = (operation: StorageOperation, key: string, value: string) => Promise<string>;
type LocalStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const resultEvent = "scenelog-storage-result";
const bridgeReadyEvent = "scenelog-bridge-ready";
const timeoutMs = 10_000;

export function sessionStorageError() {
  return Object.assign(new Error("기기에서 계정을 확인할 수 없어요."), { code: "session_storage_unavailable" });
}

function createRequestId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

function requestNativeTransform(
  project: string,
  operation: StorageOperation,
  key: string,
  value: string,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const requestId = createRequestId();
    const timeout = window.setTimeout(() => finish(null), timeoutMs);

    function finish(result: unknown) {
      window.clearTimeout(timeout);
      window.removeEventListener(resultEvent, receive);
      window.removeEventListener(bridgeReadyEvent, send);
      if (typeof result === "string" && result.length) resolve(result);
      else reject(sessionStorageError());
    }

    function receive(event: Event) {
      if (event instanceof CustomEvent && event.detail?.requestId === requestId) {
        finish(event.detail.value);
      }
    }

    function send() {
      const bridge = getSceneLogBridge();
      if (!bridge) return;
      window.removeEventListener(bridgeReadyEvent, send);
      try {
        bridge.postMessage(JSON.stringify({ type: "session-storage", requestId, project, operation, key, value }));
      } catch {
        finish(null);
      }
    }

    window.addEventListener(resultEvent, receive);
    window.addEventListener(bridgeReadyEvent, send);
    send();
  });
}

function assertStoredSession(value: string) {
  // 손상된 세션을 SDK가 빈 세션으로 간주하고 새 익명 계정으로 바꾸지 않게 한다.
  const session = JSON.parse(value);
  if (typeof session?.access_token !== "string" || !session.access_token ||
      typeof session.refresh_token !== "string" || !session.refresh_token ||
      !Number.isFinite(session.expires_at)) {
    throw sessionStorageError();
  }
}

export function createMobileSessionStorage(
  project: string,
  sessionKey: string,
  storage: LocalStorage,
  transform: TransformValue = (operation, key, value) => requestNativeTransform(project, operation, key, value),
) {
  const slot = (key: string) => `scenelog.encrypted.v1:${project}:${key}`;

  function storeEncrypted(key: string, encrypted: string) {
    const name = slot(key);
    storage.setItem(name, encrypted);
    if (storage.getItem(name) !== encrypted) throw sessionStorageError();
    storage.removeItem(key);
  }

  async function getItem(key: string): Promise<string | null> {
    try {
      const name = slot(key);
      // 복호화 중 다른 WebView에서 세션을 갱신하거나 로그아웃하면 최신 값을 다시 읽는다.
      for (let attempt = 0; attempt < 3; attempt++) {
        const encrypted = storage.getItem(name);
        if (encrypted !== null) {
          const value = await transform("decrypt", key, encrypted);
          if (encrypted !== storage.getItem(name)) continue;
          if (key === sessionKey) assertStoredSession(value);
          return value;
        }

        // 이전 버전의 평문은 기기 키로 다시 읽을 수 있고 실제로 저장된 뒤에만 지운다.
        const legacy = storage.getItem(key);
        if (legacy === null) return null;
        if (key === sessionKey) assertStoredSession(legacy);
        const migrated = await transform("encrypt", key, legacy);
        if (await transform("decrypt", key, migrated) !== legacy) throw sessionStorageError();
        if (storage.getItem(name) !== null || storage.getItem(key) !== legacy) continue;
        storeEncrypted(key, migrated);
        return legacy;
      }
    } catch {
      // JSON 파싱 오류, 인증값과 기기 저장소의 원문 오류는 SDK 로그로 전달하지 않는다.
    }
    throw sessionStorageError();
  }

  async function setItem(key: string, value: string) {
    try {
      if (key === sessionKey) assertStoredSession(value);
      const name = slot(key);
      const previous = storage.getItem(name);
      const legacy = storage.getItem(key);
      // 잠긴 기기나 다른 키로 읽을 수 없는 계정을 새 로그인으로 덮어쓰지 않는다.
      if (previous !== null) {
        const current = await transform("decrypt", key, previous);
        if (key === sessionKey) assertStoredSession(current);
      } else if (legacy !== null && key === sessionKey) {
        assertStoredSession(legacy);
      }
      const encrypted = await transform("encrypt", key, value);
      if (storage.getItem(name) !== previous || storage.getItem(key) !== legacy) throw sessionStorageError();
      storeEncrypted(key, encrypted);
    } catch {
      throw sessionStorageError();
    }
  }

  function removeItem(key: string) {
    try {
      storage.removeItem(key);
      storage.removeItem(slot(key));
    } catch {
      throw sessionStorageError();
    }
  }

  async function requireAvailable() {
    if (await getItem(sessionKey) !== null) return;
    // 첫 익명 계정을 만들기 전에 실제 기기 키와 WebView 저장소의 왕복을 확인한다.
    const probeKey = sessionKey + "-check-" + createRequestId();
    try {
      await setItem(probeKey, "check");
      if (await getItem(probeKey) !== "check") throw sessionStorageError();
    } finally {
      removeItem(probeKey);
    }
  }

  return { getItem, setItem, removeItem, requireAvailable };
}

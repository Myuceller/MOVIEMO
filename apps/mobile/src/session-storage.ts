export type SessionStorageRequest = {
  operation: "encrypt" | "decrypt";
  requestId: string;
  project: string;
  key: string;
  value: string;
};

const maxMessageLength = 512 * 1024;
const requestIdPattern = /^[a-f0-9]{32}$/;

export function readSessionStorageRequest(message: string): SessionStorageRequest | null {
  if (message.length > maxMessageLength || !message.includes('"session-storage"')) return null;
  try {
    const payload = JSON.parse(message);
    if (payload?.type !== "session-storage") return null;
    const { requestId, project, key, operation, value } = payload;
    if (typeof requestId !== "string" || !requestIdPattern.test(requestId)) return null;
    if (operation !== "encrypt" && operation !== "decrypt") return null;
    if (typeof value !== "string" || !value.length || typeof project !== "string") return null;

    const address = new URL(project);
    if (address.origin !== project || !["https:", "http:"].includes(address.protocol)) return null;
    const sessionKey = `sb-${address.hostname.split(".")[0]}-auth-token`;
    if (typeof key !== "string" || !/^[a-zA-Z0-9_.-]{1,255}$/.test(key)) return null;
    if (key !== sessionKey && !key.startsWith(sessionKey + "-")) return null;
    return { requestId, project, key, operation, value };
  } catch {
    return null;
  }
}

// 키를 새로 만드는 동안 다른 WebView가 같은 이름에 다른 키를 저장하지 않게 한다.
export function sharePendingKey<Key>(readKey: (scope: string, canCreate: boolean) => Promise<Key>) {
  const pending = new Map<string, Promise<Key>>();
  return function getKey(scope: string, canCreate: boolean) {
    const current = pending.get(scope);
    if (current) return current;
    const request = readKey(scope, canCreate).finally(() => pending.delete(scope));
    pending.set(scope, request);
    return request;
  };
}

export function sessionStorageReply(origin: string, requestId: string, value: string | null) {
  const detail = JSON.stringify({ requestId, value }).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  return `if (window === window.top && location.origin === ${JSON.stringify(origin)}) {
    window.dispatchEvent(new CustomEvent("scenelog-storage-result", { detail: ${detail} }));
  }
  true;`;
}

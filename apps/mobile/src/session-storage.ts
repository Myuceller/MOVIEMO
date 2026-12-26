export interface SessionStorageRequest {
  operation: "encrypt" | "decrypt";
  project: string;
  key: string;
  value: string;
}

interface SessionFiles {
  read(key: string): Promise<string | null>;
  replace(key: string, encrypted: string): Promise<void>;
  remove(key: string): void;
}

// 세션 갱신과 로그아웃이 겹쳐도 마지막에 요청된 변경이 최종 상태가 된다.
export function createSessionStorage(
  project: string,
  files: SessionFiles,
  transform: (request: SessionStorageRequest) => Promise<string | null>,
) {
  let pending = Promise.resolve();

  function serialize<T>(action: () => Promise<T>) {
    const result = pending.then(action);
    pending = result.then(() => undefined, () => undefined);
    return result.catch(() => {
      throw Object.assign(new Error("기기 계정 저장소 오류"), { code: "session_storage_unavailable" });
    });
  }

  function getItem(key: string) {
    return serialize(async () => {
      const value = await files.read(key);
      if (value === null) return null;
      const plaintext = await transform({ operation: "decrypt", project, key, value });
      if (!plaintext) throw new Error("세션을 복원하지 못했어요.");
      return plaintext;
    });
  }

  function setItem(key: string, value: string) {
    return serialize(async () => {
      const encrypted = await transform({ operation: "encrypt", project, key, value });
      if (!encrypted) throw new Error("세션을 암호화하지 못했어요.");
      await files.replace(key, encrypted);
    });
  }

  function removeItem(key: string) {
    return serialize(async () => files.remove(key));
  }

  return { getItem, setItem, removeItem };
}

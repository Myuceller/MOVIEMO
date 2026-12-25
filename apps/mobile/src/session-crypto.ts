import {
  AESKeySize, AESEncryptionKey, AESSealedData, CryptoDigestAlgorithm,
  aesDecryptAsync, aesEncryptAsync, digestStringAsync, randomUUID,
} from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { Directory, File, Paths } from "expo-file-system";
import { authFailure } from "./auth/config";
import { checkStoredAccount, quarantineDirectory, sessionDirectoryName } from "./auth/recovery";
import { createSessionStorage, type SessionStorageRequest } from "./session-storage";

// 기기 보안 저장소에는 긴 세션 대신 앱 출처와 Supabase 프로젝트별 256비트 키만 보관한다.
async function getKey(keyName: string, canCreate: boolean) {
  const encoded = await SecureStore.getItemAsync(keyName);
  if (encoded !== null) return AESEncryptionKey.import(encoded, "base64");
  if (!canCreate) throw new Error("세션 키를 찾을 수 없어요.");

  const key = await AESEncryptionKey.generate(AESKeySize.AES256);
  await SecureStore.setItemAsync(keyName, await key.encoded("base64"), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  return key;
}

async function transformSessionValue(keyName: string, request: SessionStorageRequest) {
  const key = await getKey(keyName, request.operation === "encrypt");
  // 저장 항목을 추가 인증 데이터로 묶어 세션과 계정 연결 대기값을 서로 바꿔 쓸 수 없게 한다.
  const encoder = new TextEncoder();
  const additionalData = encoder.encode(request.key);
  if (request.operation === "encrypt") {
    const sealed = await aesEncryptAsync(encoder.encode(request.value), key, { additionalData });
    return sealed.combined("base64");
  }
  const sealed = AESSealedData.fromCombined(request.value);
  const plaintext = await aesDecryptAsync(sealed, key, { additionalData });
  return new TextDecoder().decode(plaintext);
}

function storageScope(origin: string, project: string) {
  return digestStringAsync(CryptoDigestAlgorithm.SHA256, JSON.stringify([origin, project]));
}

export async function quarantineDeviceSession(origin: string, project: string) {
  const scope = await storageScope(origin, project);
  quarantineDirectory(scope, randomUUID(), name => new Directory(Paths.document, name));
}

// 새 폴더에만 새 키 이름을 부여한다. 이전 형식의 키와 격리한 파일의 키는 덮어쓰지 않는다.
function sessionKeyName(scope: string, directory: Directory) {
  const entries = directory.list();
  let marker = entries.find(entry => /^key-[a-f0-9-]{36}$/.test(entry.name));
  if (!entries.length) {
    marker = new File(directory, "key-" + randomUUID());
    marker.create();
  }
  return "scenelog.session." + scope + (marker ? "." + marker.name : "");
}

export async function createDeviceStorage(origin: string, project: string) {
  const expectedProject = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  if ((!__DEV__ && !origin.startsWith("https://")) || !project.startsWith("https://") ||
      (expectedProject && new URL(expectedProject).origin !== project)) {
    throw authFailure("supabase_not_configured");
  }
  const storage = await openEncryptedStorage(origin, project);
  const sessionKey = "sb-" + new URL(project).hostname.split(".")[0] + "-auth-token";
  await checkStoredAccount(storage, sessionKey);

  return {
    ...storage,
    async requireAvailable() {
      const key = "check";
      await storage.setItem(key, "ready");
      const result = await storage.getItem(key);
      await storage.removeItem(key);
      if (result !== "ready") throw authFailure("session_storage_unavailable");
    },
  };
}

// 기기 기록은 인증 설정을 못 읽거나 손상된 세션을 격리하더라도 사용할 수 있어야 한다.
export function createArchiveStorage(origin: string) {
  return openEncryptedStorage(origin, "device-archive");
}

async function openEncryptedStorage(origin: string, project: string) {
  const scope = await storageScope(origin, project);
  const directory = new Directory(Paths.document, sessionDirectoryName(scope));
  directory.create({ idempotent: true });
  let keyName: string;
  try {
    keyName = sessionKeyName(scope, directory);
  } catch {
    throw authFailure("session_storage_unavailable");
  }

  function versions(key: string) {
    if (!/^[\w.-]+$/.test(key)) throw new Error("잘못된 저장 항목이에요.");
    const prefix = key + ".";
    return directory.list()
      .filter((entry): entry is File => entry instanceof File &&
        entry.name.startsWith(prefix) && /^\d+$/.test(entry.name.slice(prefix.length)))
      .sort((first, second) => Number(second.name.slice(prefix.length)) - Number(first.name.slice(prefix.length)));
  }

  return createSessionStorage(project, {
    async read(key) {
      const [latest] = versions(key);
      return latest ? latest.text() : null;
    },
    async replace(key, encrypted) {
      // 새 파일을 전부 쓴 뒤 이름을 확정한다. 쓰는 도중 앱이 종료되면 직전 파일을 복원한다.
      const previous = versions(key);
      const revision = Number(previous[0]?.name.slice(key.length + 1) ?? 0) + 1;
      const staging = new File(directory, key + ".writing");
      await staging.write(encrypted);
      staging.rename(key + "." + revision);
      for (const file of previous) file.delete();
    },
    remove(key) {
      // 이전 버전부터 지워 로그아웃이 중단돼도 오래된 세션은 되살리지 않는다.
      for (const file of versions(key).reverse()) file.delete();
    },
  }, request => transformSessionValue(keyName, request));
}

import {
  AESKeySize, AESEncryptionKey, AESSealedData, CryptoDigestAlgorithm,
  aesDecryptAsync, aesEncryptAsync, digestStringAsync,
} from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { sharePendingKey, type SessionStorageRequest } from "./session-storage";

// 기기 보안 저장소에는 긴 세션 대신 앱 출처와 Supabase 프로젝트별 256비트 키만 보관한다.
const getKey = sharePendingKey(async (scope, canCreate) => {
  const digest = await digestStringAsync(CryptoDigestAlgorithm.SHA256, scope);
  const keyName = "scenelog.session." + digest;
  const encoded = await SecureStore.getItemAsync(keyName);
  if (encoded !== null) return AESEncryptionKey.import(encoded, "base64");
  if (!canCreate) throw new Error("세션 키를 찾을 수 없어요.");

  const key = await AESEncryptionKey.generate(AESKeySize.AES256);
  await SecureStore.setItemAsync(keyName, await key.encoded("base64"), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  return key;
});

export async function transformSessionValue(origin: string, request: SessionStorageRequest) {
  if (!__DEV__ && (!origin.startsWith("https://") || !request.project.startsWith("https://"))) return null;
  const project = process.env.EXPO_PUBLIC_SUPABASE_URL;
  if (project && new URL(project).origin !== request.project) return null;
  const scope = JSON.stringify([origin, request.project]);
  const key = await getKey(scope, request.operation === "encrypt");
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

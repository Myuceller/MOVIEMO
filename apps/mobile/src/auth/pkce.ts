import { fromByteArray } from "base64-js";
import { CryptoDigestAlgorithm, digest, getRandomValues } from "expo-crypto";

// Supabase의 PKCE 구현은 Web Crypto가 없으면 검증값을 그대로 보내는 plain 방식으로 낮춘다.
// Hermes에 빠진 연산만 Expo가 제공하는 네이티브 구현으로 채운다.
export function preparePKCE() {
  if (!globalThis.crypto) Object.defineProperty(globalThis, "crypto", { value: {}, configurable: true });
  if (!globalThis.crypto.getRandomValues) {
    Object.defineProperty(globalThis.crypto, "getRandomValues", { value: getRandomValues });
  }
  if (!globalThis.crypto.subtle) {
    Object.defineProperty(globalThis.crypto, "subtle", {
      value: {
        digest(name: string, data: Uint8Array<ArrayBuffer>) {
          if (name !== "SHA-256") throw new Error("지원하지 않는 해시 방식이에요.");
          return digest(CryptoDigestAlgorithm.SHA256, data);
        },
      },
    });
  }
  if (!globalThis.btoa) {
    globalThis.btoa = value => fromByteArray(Uint8Array.from(value, char => char.charCodeAt(0)));
  }
  if (!globalThis.crypto.subtle.digest || typeof TextEncoder === "undefined") {
    throw new Error("이 기기에서 인증을 시작할 수 없어요.");
  }
}

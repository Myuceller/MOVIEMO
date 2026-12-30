import { isRunningInExpoGo } from "expo";
import Constants from "expo-constants";
import { CryptoDigestAlgorithm, digestStringAsync } from "expo-crypto";
import { Platform } from "react-native";
import { createAuthState } from "./browser";
import { authFailure } from "./config";
import type { NativeSocialClient } from "./social-sign-in";

interface SocialConfig {
  webClientId?: string;
  iosClientId?: string;
  kakaoAppKey?: string;
}

const config: SocialConfig = Constants.expoConfig?.extra?.socialLogin ?? {};

async function googleIdToken(nonce: string, signal: AbortSignal) {
  const { webClientId, iosClientId } = config;
  if (!webClientId || (Platform.OS === "ios" && !iosClientId)) throw authFailure("social_unavailable");
  const { GoogleOneTapSignIn } = await import("react-native-nitro-google-signin");
  if (signal.aborted) return null;
  GoogleOneTapSignIn.configure({ webClientId, iosClientId, nonce });
  if (Platform.OS === "android") await GoogleOneTapSignIn.checkPlayServices(false);
  if (signal.aborted) return null;
  const result = await GoogleOneTapSignIn.presentExplicitSignIn();
  if (result.type === "cancelled") return null;
  if (result.type === "noSavedCredentialFound") throw authFailure("social_unavailable");
  if (result.type !== "success" || !result.data?.idToken) throw authFailure("oauth_failed");
  return result.data.idToken;
}

let kakaoReady: Promise<void> | undefined;

async function kakaoIdToken(nonce: string, signal: AbortSignal) {
  if (!config.kakaoAppKey) throw authFailure("social_unavailable");
  const { initializeKakaoSDK } = await import("@react-native-kakao/core");
  const { isKakaoTalkLoginAvailable, login } = await import("@react-native-kakao/user");
  kakaoReady ??= initializeKakaoSDK(config.kakaoAppKey).catch(error => {
    kakaoReady = undefined;
    throw error;
  });
  await kakaoReady;
  const canOpenTalk = await isKakaoTalkLoginAvailable();
  if (!canOpenTalk) throw authFailure("social_unavailable");
  if (signal.aborted) return null;
  const result = await login({ nonce, ios: { launchMethod: "CustomScheme" } });
  if (!result.idToken) throw authFailure("oauth_failed");
  return result.idToken;
}

export const nativeSocial: NativeSocialClient = {
  randomValue: createAuthState,
  hashNonce: nonce => digestStringAsync(CryptoDigestAlgorithm.SHA256, nonce),
  async authorize(provider, hashedNonce, signal) {
    if (isRunningInExpoGo()) throw authFailure("unsupported");
    if (provider === "google") return googleIdToken(hashedNonce, signal);
    return kakaoIdToken(hashedNonce, signal);
  },
};

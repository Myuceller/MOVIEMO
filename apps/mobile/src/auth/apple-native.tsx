import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { isRunningInExpoGo } from "expo";
import * as Apple from "expo-apple-authentication";
import { CryptoDigestAlgorithm, digestStringAsync } from "expo-crypto";
import { useAppearance } from "../appearance";
import { createAuthState } from "./browser";
import type { AppleSignInClient } from "./apple-sign-in";

export function isAppleSignInEnabled() {
  return Platform.OS === "ios" && process.env.EXPO_PUBLIC_APPLE_SIGN_IN === "true" && !isRunningInExpoGo();
}

export const nativeApple: AppleSignInClient = {
  randomValue: createAuthState,
  hashNonce: nonce => digestStringAsync(CryptoDigestAlgorithm.SHA256, nonce),
  authorize: ({ state, nonce, requestEmail }) => Apple.signInAsync({
    state, nonce, requestedScopes: requestEmail ? [Apple.AppleAuthenticationScope.EMAIL] : [],
  }),
};

export function AppleSignInButton({ disabled, onPress }: { disabled: boolean; onPress: () => void }) {
  const { isDark } = useAppearance();
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (!isAppleSignInEnabled()) return;
    let active = true;
    void Apple.isAvailableAsync().then(supported => {
      if (active) setAvailable(supported);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  if (!available) return null;
  return (
    <Apple.AppleAuthenticationButton
      buttonType={Apple.AppleAuthenticationButtonType.SIGN_IN}
      buttonStyle={isDark ? Apple.AppleAuthenticationButtonStyle.WHITE : Apple.AppleAuthenticationButtonStyle.BLACK}
      cornerRadius={16}
      style={{ width: "100%", height: 50, opacity: disabled ? 0.5 : 1 }}
      accessibilityState={{ disabled }}
      pointerEvents={disabled ? "none" : "auto"}
      onPress={onPress}
    />
  );
}

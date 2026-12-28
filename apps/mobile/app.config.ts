import type { ConfigContext } from "expo/config";
import { withEntitlementsPlist, type ConfigPlugin } from "expo/config-plugins";

// Expo가 설치된 Apple 모듈을 자동 등록하므로 개인 팀용 빌드에서는 서명 권한도 제거한다.
const withoutAppleSignIn: ConfigPlugin = config => withEntitlementsPlist(config, settings => {
  delete settings.modResults["com.apple.developer.applesignin"];
  return settings;
});

export default function configureMobileApp({ config }: ConfigContext) {
  const enabled = process.env.EXPO_PUBLIC_APPLE_SIGN_IN === "true";
  return {
    ...config,
    ios: { ...config.ios, usesAppleSignIn: enabled },
    plugins: [...(config.plugins ?? []), enabled ? "expo-apple-authentication" : withoutAppleSignIn],
  };
}

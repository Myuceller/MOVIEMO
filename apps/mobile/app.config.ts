import type { ConfigContext } from "expo/config";
import { withEntitlementsPlist, type ConfigPlugin } from "expo/config-plugins";

// Expo는 GLView를 리플렉션으로 생성하고 네이티브 렌더러는 JNI로 flush를 호출한다.
// R8이 이 진입점을 제거하면 홈 화면을 그리는 순간 앱이 종료된다.
const androidGlKeepRules = `
-keep class expo.modules.gl.GLView {
    public <init>(android.content.Context, expo.modules.kotlin.AppContext);
}
-keepclassmembers class expo.modules.gl.GLContext {
    public void flush();
}
`.trim();

// Expo가 설치된 Apple 모듈을 자동 등록하므로 개인 팀용 빌드에서는 서명 권한도 제거한다.
const withoutAppleSignIn: ConfigPlugin = config => withEntitlementsPlist(config, settings => {
  delete settings.modResults["com.apple.developer.applesignin"];
  return settings;
});

export default function configureMobileApp({ config }: ConfigContext) {
  const enabled = process.env.EXPO_PUBLIC_APPLE_SIGN_IN === "true";
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();
  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();
  const kakaoAppKey = process.env.EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY?.trim();
  const plugins = [...(config.plugins ?? []), enabled ? "expo-apple-authentication" : withoutAppleSignIn];
  // SDK는 키를 넣지 않은 개발 빌드에서도 네이티브 의존성으로 연결된다.
  plugins.push(["expo-build-properties", {
    ios: iosClientId ? {} : {
      // URL 스킴을 설정하지 않아도 Google SDK가 Swift에서 읽을 수 있는 모듈이 필요하다.
      extraPods: ["AppCheckCore", "GoogleUtilities", "RecaptchaInterop"].map(name => ({ name, modular_headers: true })),
    },
    android: {
      extraMavenRepos: ["https://devrepo.kakao.com/nexus/content/groups/public/"],
      extraProguardRules: androidGlKeepRules,
    },
  }]);
  if (iosClientId) {
    const iosUrlScheme = iosClientId.split(".").reverse().join(".");
    plugins.push(["react-native-nitro-google-signin", { iosUrlScheme }]);
  }
  if (kakaoAppKey) {
    plugins.push(["@react-native-kakao/core", {
      nativeAppKey: kakaoAppKey,
      android: { authCodeHandlerActivity: true },
      ios: { handleKakaoOpenUrl: true },
    }]);
  }
  return {
    ...config,
    ios: { ...config.ios, usesAppleSignIn: enabled },
    plugins,
    extra: { ...config.extra, socialLogin: { webClientId, iosClientId, kakaoAppKey } },
  };
}

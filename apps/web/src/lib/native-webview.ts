declare global {
  interface Window {
    ReactNativeWebView?: { postMessage(message: string): void };
  }
}

export function isSceneLogWebView() {
  return typeof window !== "undefined" && /(?:^|\s)SceneLogNative\/1(?:\s|$)/.test(window.navigator.userAgent);
}

export function getSceneLogBridge() {
  if (!isSceneLogWebView()) return null;
  const bridge = window.ReactNativeWebView;
  return typeof bridge?.postMessage === "function" ? bridge : null;
}

declare global {
  interface Window {
    ReactNativeWebView?: { postMessage(message: string): void };
  }
}

export function getSceneLogBridge() {
  if (typeof window === "undefined") return null;
  if (!/(?:^|\s)SceneLogNative\/1(?:\s|$)/.test(window.navigator.userAgent)) return null;
  const bridge = window.ReactNativeWebView;
  return typeof bridge?.postMessage === "function" ? bridge : null;
}

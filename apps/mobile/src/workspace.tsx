import { useCallback, useMemo, useRef, useState } from "react";
import { useFocusEffect, useIsFocused } from "@react-navigation/native";
import { isRunningInExpoGo } from "expo";
import * as WebBrowser from "expo-web-browser";
import { ActivityIndicator, Alert, AppState, BackHandler, Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { createFigureMotion } from "./figure/figure-motion";
import { NativeFigure, type Stage } from "./figure/native-figure";
import { stageScript } from "./figure/stage-script";
import { isWorkspaceSource, publicLinkScript, publicPath, readFigureEvent, readPublicLink, resolveLink } from "./navigation";
import { loginResultScript, readLoginRequest, startLoginAttempt, type LoginRequest } from "./social-login";
import { transformSessionValue } from "./session-crypto";
import { readSessionStorageRequest, sessionStorageReply, type SessionStorageRequest } from "./session-storage";

const workspaceScript = publicLinkScript + stageScript;
const openAuthSession = isRunningInExpoGo() ? null : WebBrowser.openAuthSessionAsync;

interface WorkspaceProps {
  origin: string;
  url: string;
  onExit?: () => void;
  onNavigate: (path: string) => void;
}

// 편집 중이면 웹의 저장 전 확인 절차를 먼저 거친다. 해시 탭도 브라우저 방문 기록에 포함된다.
function backScript(canGoBack: boolean) {
  return `
(function () {
  const dialog = Array.from(document.querySelectorAll('dialog[open]')).at(-1);
  if (dialog) {
    if (dialog.dispatchEvent(new Event('cancel', {cancelable: true}))) dialog.close();
    return;
  }
  const closeCards = document.querySelector('[data-taste-deck-close]');
  if (closeCards) {
    closeCards.click();
    return;
  }
  if (${canGoBack}) history.back();
  else window.ReactNativeWebView.postMessage('exit');
})();
true;
`;
}

function openExternal(url: URL) {
  void Linking.openURL(url.href).catch(() => Alert.alert("링크를 열 수 없어요."));
}

export function Workspace({ origin, url, onExit, onNavigate }: WorkspaceProps) {
  const webView = useRef<WebView<unknown>>(null);
  const documentVersion = useRef(0);
  const pendingLogin = useRef<ReturnType<typeof startLoginAttempt> | null>(null);
  const width = useRef(0);
  const canGoBack = useRef(false);
  const [motion] = useState(createFigureMotion);
  const [stage, setStage] = useState<Stage | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const isFocused = useIsFocused();
  // 새 배포의 HTML을 먼저 확인한다. 해시가 붙은 스크립트와 이미지는 캐시에서 재사용한다.
  const source = useMemo(() => ({
    uri: url,
    headers: { "Cache-Control": "no-cache" },
  }), [url]);

  useFocusEffect(useCallback(() => {
    const currentView = webView.current;
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") pendingLogin.current?.checkExpiration();
    });
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!webView.current || failed) return false;
      webView.current.injectJavaScript(backScript(canGoBack.current));
      return true;
    });
    return () => {
      appState.remove();
      const login = pendingLogin.current;
      if (login) {
        login.cancel();
        pendingLogin.current = null;
        currentView?.injectJavaScript(loginResultScript(origin, { state: login.state, status: "cancel" }));
      }
      back.remove();
    };
  }, [failed, origin]));

  const notifyFigure = useCallback((name: "scenelog-frame" | "scenelog-failure", id: string) => {
    webView.current?.injectJavaScript(
      `window.dispatchEvent(new CustomEvent('${name}', { detail: ${JSON.stringify(id)} })); true;`
    );
  }, []);

  const showFigure = useCallback((id: string) => notifyFigure("scenelog-frame", id), [notifyFigure]);
  const handleFailure = useCallback((id: string) => {
    notifyFigure("scenelog-failure", id);
    setStage((current) => current?.id === id ? null : current);
  }, [notifyFigure]);

  function signIn(request: LoginRequest) {
    const sender = webView.current;
    if (!sender || !isFocused) return;
    if (pendingLogin.current) {
      if (pendingLogin.current.state !== request.state) {
        sender.injectJavaScript(loginResultScript(origin, { state: request.state, status: "error" }));
      }
      return;
    }
    pendingLogin.current = startLoginAttempt(request, {
      origin,
      supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
      openBrowser: openAuthSession,
      dismissBrowser: Platform.OS === "ios" ? WebBrowser.dismissAuthSession : undefined,
      onResult(result) {
        pendingLogin.current = null;
        if (sender === webView.current) sender.injectJavaScript(loginResultScript(origin, result));
      },
    });
  }

  async function handleStorageRequest(request: SessionStorageRequest) {
    const version = documentVersion.current;
    const value = await transformSessionValue(origin, request).catch(() => null);
    if (version !== documentVersion.current) return;
    webView.current?.injectJavaScript(sessionStorageReply(origin, request.requestId, value));
  }

  function handleMessage({ nativeEvent }: WebViewMessageEvent) {
    if (!isWorkspaceSource(nativeEvent.url, origin)) return;
    const storageRequest = readSessionStorageRequest(nativeEvent.data);
    if (storageRequest) {
      void handleStorageRequest(storageRequest);
      return;
    }
    const login = readLoginRequest(nativeEvent.data);
    if (login) {
      signIn(login);
      return;
    }
    if (nativeEvent.data === "social-login") {
      Alert.alert("앱과 연결된 웹 서버를 업데이트한 뒤 다시 시도해 주세요.");
      return;
    }
    if (nativeEvent.data === "exit") {
      if (onExit) onExit();
      else BackHandler.exitApp();
      return;
    }
    const destination = readPublicLink(nativeEvent.data, origin);
    if (destination) {
      onNavigate(destination);
      return;
    }
    const event = readFigureEvent(nativeEvent.data, width.current);
    if (!event) return;
    if (event.type === "stage") {
      setStage(event.stage);
      return;
    }
    if (event.type === "pause" || event.type === "dispose") {
      // 탭이 바뀌어도 준비한 GL 컨텍스트는 유지하고, 화면을 떠나면 함께 해제한다.
      setStage((current) => {
        if (current?.id !== event.id) return current;
        return { ...current, visible: false };
      });
      return;
    }
    if (event.id !== stage?.id) return;
    switch (event.type) {
      case "look":
        motion.lookAt(event.x, event.y, performance.now());
        break;
      case "release":
        motion.release(performance.now());
        break;
      case "glasses":
        motion.tapGlasses(performance.now());
        break;
    }
  }

  function shouldLoad(address: string) {
    const link = resolveLink(address, origin);
    if (link.type === "blocked") return false;
    if (link.type === "external") {
      if (link.url.pathname === "/auth/v1/authorize") {
        Alert.alert("소셜 로그인을 시작하지 못했어요. 로그인 화면에서 다시 시도해 주세요.");
      } else {
        openExternal(link.url);
      }
      return false;
    }
    const destination = publicPath(link.url);
    if (destination) {
      onNavigate(destination);
      return false;
    }
    return true;
  }

  if (failed) {
    return (
      <View style={styles.center}>
        <Text accessibilityRole="alert" style={styles.notice}>페이지에 연결하지 못했어요.</Text>
        <Pressable onPress={() => { setFailed(false); setAttempt(attempt + 1); }} accessibilityRole="button">
          <Text style={styles.action}>다시 시도</Text>
        </Pressable>
        {onExit && (
          <Pressable onPress={onExit} accessibilityRole="button">
            <Text style={styles.action}>돌아가기</Text>
          </Pressable>
        )}
      </View>
    );
  }

  return (
    <View style={styles.container} onLayout={({ nativeEvent }) => {
      width.current = nativeEvent.layout.width;
      webView.current?.injectJavaScript("window.dispatchEvent(new Event('scenelog-layout')); true;");
    }}>
      {stage && (
        <NativeFigure
          key={`${Math.round(stage.width)}-${Math.round(stage.height)}`}
          stage={{ ...stage, visible: stage.visible && isFocused }}
          motion={motion}
          onReady={showFigure}
          onFailure={handleFailure}
        />
      )}
      <WebView<unknown>
        ref={webView}
        key={attempt}
        source={source}
        onLoadStart={() => {
          documentVersion.current++;
          pendingLogin.current?.cancel();
          pendingLogin.current = null;
        }}
        cacheMode={__DEV__ ? "LOAD_NO_CACHE" : "LOAD_DEFAULT"}
        style={styles.transparent}
        containerStyle={styles.transparent}
        applicationNameForUserAgent="SceneLogNative/1"
        originWhitelist={["*"]}
        onShouldStartLoadWithRequest={(request) => shouldLoad(request.url)}
        onOpenWindow={({ nativeEvent }) => {
          if (shouldLoad(nativeEvent.targetUrl)) {
            const target = new URL(nativeEvent.targetUrl, origin);
            onNavigate(target.pathname + target.search + target.hash);
          }
        }}
        onMessage={handleMessage}
        injectedJavaScriptBeforeContentLoaded={workspaceScript}
        injectedJavaScript={workspaceScript}
        onNavigationStateChange={(state) => {
          canGoBack.current = state.canGoBack;
          const link = resolveLink(state.url, origin);
          if (link.type === "internal" && link.url.pathname !== "/app") setStage(null);
        }}
        startInLoadingState
        renderLoading={() => <ActivityIndicator style={StyleSheet.absoluteFill} color="#ff4b21" />}
        onError={() => setFailed(true)}
        onContentProcessDidTerminate={() => setFailed(true)}
        onRenderProcessGone={() => setFailed(true)}
        allowFileAccess={false}
        domStorageEnabled
        sharedCookiesEnabled={false}
        textZoom={100}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, overflow: "hidden" },
  transparent: { backgroundColor: "transparent" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  notice: { fontSize: 18, color: "#161616", marginBottom: 22 },
  action: { fontSize: 16, fontWeight: "600", padding: 14, color: "#c73812" },
});

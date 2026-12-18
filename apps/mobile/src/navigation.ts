export const APP_HOME_PATH = "/app";
const publicPagePathPattern = /^\/(?:films|movies\/[1-9]\d*)?$/;
const publicLinkPrefix = "native-link:";

// Next.js Link는 문서를 다시 로드하지 않아 WebView의 요청 검사만으로는 탭을 감지할 수 없다.
export const publicLinkScript = `
(function () {
  if (window.sceneLogLinksInstalled || !window.ReactNativeWebView) return;
  window.sceneLogLinksInstalled = true;
  document.addEventListener('click', function (event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest?.('a[href]');
    if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
    if (link.origin !== window.location.origin || link.username || link.password) return;
    if (!${publicPagePathPattern}.test(link.pathname)) return;
    event.preventDefault();
    window.ReactNativeWebView.postMessage('${publicLinkPrefix}' + link.href);
  }, true);
})();
true;
`;

// 개발 중에는 Expo를 실행한 컴퓨터의 Next.js에 연결한다. 포트가 다르면 명시한 주소를 우선한다.
export function readServerOrigin(configuredUrl: string | undefined, developmentHost?: string) {
  try {
    const address = configuredUrl?.trim() || (developmentHost
      ? `http://${new URL("http://" + developmentHost).hostname}:3000`
      : "https://scenelog-nine.vercel.app");
    const url = new URL(address);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function publicPath(url: URL) {
  if (!publicPagePathPattern.test(url.pathname)) return null;
  if (url.pathname === "/") {
    const isLegacyTab = /^#(discover|diary|collection|themes|friends|print)$/.test(url.hash);
    return isLegacyTab ? APP_HOME_PATH + url.hash : APP_HOME_PATH;
  }
  return url.pathname + url.search;
}

export function readPublicLink(message: string, origin: string) {
  if (!message.startsWith(publicLinkPrefix)) return null;
  const link = resolveLink(message.slice(publicLinkPrefix.length), origin);
  return link.type === "internal" ? publicPath(link.url) : null;
}

// Android WebMessageListener는 출처만 전달하고, iOS는 문서 경로까지 포함한다.
export function isWorkspaceSource(address: string, origin: string) {
  return address === origin || address.startsWith(origin + "/");
}

export function resolveLink(address: string, origin: string) {
  try {
    const url = new URL(address, origin);
    if (url.username || url.password) return { type: "blocked" } as const;
    if (url.origin === origin && (url.protocol === "http:" || url.protocol === "https:")) {
      return { type: "internal", url } as const;
    }
    if (url.protocol === "https:") return { type: "external", url } as const;
  } catch {
    // 잘못된 주소는 시스템 브라우저에도 넘기지 않는다.
  }
  return { type: "blocked" } as const;
}

export function readFigureEvent(data: string, viewWidth: number) {
  if (data.length > 1024) return null;
  let message: unknown;
  try {
    message = JSON.parse(data);
  } catch {
    return null;
  }
  if (!message || typeof message !== "object" || !("type" in message) || !("id" in message)) return null;
  const { id, type } = message;
  if (typeof id !== "string" || !/^[0-9.-]{1,60}$/.test(id)) return null;
  if (type === "glasses" || type === "release" || type === "pause" || type === "dispose") {
    return { type, id } as const;
  }
  if (type === "look" && "x" in message && "y" in message) {
    const { x, y } = message;
    if (typeof x === "number" && typeof y === "number" && Number.isFinite(x) && Number.isFinite(y)) {
      return { type, id, x, y } as const;
    }
  }
  if (type !== "stage" || !("viewport" in message) || !("top" in message) || !("left" in message) ||
      !("width" in message) || !("height" in message)) return null;
  const { viewport, top, left, width, height } = message;
  if (typeof viewport !== "number" || typeof top !== "number" || typeof left !== "number" ||
      typeof width !== "number" || typeof height !== "number" ||
      ![viewport, top, left, width, height].every(Number.isFinite) || viewport <= 0) return null;
  if (!Number.isSafeInteger(viewport) || !Number.isFinite(viewWidth) || viewWidth <= 0) return null;
  const scale = viewWidth / viewport;
  if (width * scale < 40 || width * scale > viewWidth + 1 || height * scale < 40 || height * scale > 1200 ||
      Math.abs(left) > viewport || Math.abs(top * scale) > 3000) return null;
  return {
    type, id,
    stage: {
      id, visible: true, left: left * scale, top: top * scale,
      width: width * scale, height: height * scale,
    },
  } as const;
}

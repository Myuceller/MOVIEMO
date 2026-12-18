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
  if (url.pathname === "/" && !url.hash) return "/";
  if (url.pathname === "/films" || /^\/movies\/[1-9]\d*$/.test(url.pathname)) {
    return url.pathname + url.search;
  }
  return null;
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

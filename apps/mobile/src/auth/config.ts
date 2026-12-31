export interface PublicConfig {
  url: string;
  key: string;
}

export function authFailure(code: string) {
  return Object.assign(new Error(code), { code });
}

// 첫 실행 때 네트워크가 늦게 연결되면 읽기 전용 설정 요청만 한 번 더 보낸다.
// 익명 가입과 세션 복원은 재시도 범위에 포함하지 않는다.
async function requestPublicConfig(origin: string, request: typeof fetch) {
  const read = () => request(origin + "/api/auth/mobile-config", {
    signal: AbortSignal.timeout(12_000),
    redirect: "error",
  });
  let response: Response;
  try {
    response = await read();
  } catch (error) {
    if (!(error instanceof TypeError) && !(error instanceof Error && error.name === "TimeoutError")) {
      throw error;
    }
    return read();
  }
  if ([502, 503, 504].includes(response.status)) return read();
  return response;
}

export async function loadPublicConfig(origin: string, development: boolean, request = fetch): Promise<PublicConfig> {
  const server = new URL(origin);
  const loopback = ["127.0.0.1", "localhost"].includes(server.hostname);
  if (server.protocol !== "https:" && !(development && loopback && server.protocol === "http:")) {
    throw authFailure("insecure_origin");
  }

  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  let config: PublicConfig;
  if (url && key) {
    config = { url, key };
  } else {
    const response = await requestPublicConfig(origin, request);
    if (!response.ok) throw authFailure("supabase_not_configured");
    config = await response.json();
  }
  if (typeof config?.url !== "string" || typeof config.key !== "string" || !config.key.startsWith("sb_publishable_")) {
    throw authFailure("supabase_not_configured");
  }
  const project = new URL(config.url);
  if (project.protocol !== "https:" || project.username || project.password || project.port ||
    (url && project.origin !== new URL(url).origin) || (key && config.key !== key)) {
    throw authFailure("supabase_not_configured");
  }
  return { url: project.origin, key: config.key };
}

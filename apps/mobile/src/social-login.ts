const appCallback = "com.myuceller.scenelog://auth/callback";
const statePattern = /^[a-f0-9]{32}$/;
const codePattern = /^[A-Za-z0-9_-]{16,256}$/;
const challengePattern = /^[A-Za-z0-9_-]{43}$/;

export type LoginRequest = { state: string; url: string };
type LoginResult =
  | { state: string; status: "success"; code: string }
  | { state: string; status: "error" | "cancel" | "unsupported" };
type OpenBrowser = (url: string, redirect: string) => Promise<{ type: string; url?: string }>;

export function readLoginRequest(data: string): LoginRequest | null {
  if (data.length > 4096 || !data.includes('"social-login"')) return null;
  try {
    const request = JSON.parse(data);
    if (request?.type !== "social-login" || typeof request.state !== "string") return null;
    if (!statePattern.test(request.state) || typeof request.url !== "string") return null;
    return { state: request.state, url: request.url };
  } catch {
    return null;
  }
}

function isAuthorizationUrl(request: LoginRequest, origin: string, supabaseUrl?: string) {
  const address = new URL(request.url);
  if (address.protocol !== "https:" || address.username || address.password || address.hash) return false;
  if (address.pathname !== "/auth/v1/authorize" || address.port) return false;
  if (supabaseUrl) {
    if (address.origin !== new URL(supabaseUrl).origin) return false;
  } else if (!/^[a-z0-9-]+\.supabase\.co$/.test(address.hostname)) {
    return false;
  }

  const callback = new URL("/auth/callback", origin);
  if (callback.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(callback.hostname)) return false;
  callback.hash = "app_state=" + request.state;
  const params = address.searchParams;
  const provider = params.get("provider");
  if (provider !== "google" && provider !== "kakao") return false;
  if (params.get("redirect_to") !== callback.href) return false;
  if (params.get("code_challenge_method")?.toLowerCase() !== "s256") return false;
  if (!challengePattern.test(params.get("code_challenge") ?? "")) return false;
  // SDK에서 만든 필수 파라미터 외에는 카카오의 프로필 권한만 허용한다.
  const expectedCount = provider === "kakao" ? 5 : 4;
  if (provider === "kakao" && params.get("scope") !== "profile_nickname,profile_image") return false;
  return Array.from(params.keys()).length === expectedCount;
}

function readCallbackCode(address: string, state: string) {
  const callback = new URL(address);
  if (address.split("?")[0] !== appCallback || callback.hash) return null;
  const params = callback.searchParams;
  if (params.get("state") !== state || Array.from(params.keys()).length !== 2) return null;
  const code = params.get("code");
  return code && codePattern.test(code) ? code : null;
}

export async function openSocialLogin(
  request: LoginRequest,
  origin: string,
  openBrowser: OpenBrowser | null,
  supabaseUrl?: string,
): Promise<LoginResult> {
  const { state } = request;
  if (!openBrowser) return { state, status: "unsupported" };
  try {
    if (!statePattern.test(state) || !isAuthorizationUrl(request, origin, supabaseUrl)) {
      return { state, status: "error" };
    }
    const result = await openBrowser(request.url, appCallback);
    if (result.type === "cancel" || result.type === "dismiss") return { state, status: "cancel" };
    if (result.type === "success" && result.url) {
      const code = readCallbackCode(result.url, state);
      if (code) return { state, status: "success", code };
    }
  } catch {
    // 브라우저 오류에 인증 주소와 코드가 포함될 수 있어 원문은 전달하지 않는다.
  }
  return { state, status: "error" };
}

export function loginResultScript(origin: string, result: LoginResult) {
  return `if (location.origin === ${JSON.stringify(origin)}) {
    window.dispatchEvent(new CustomEvent("scenelog-auth-result", { detail: ${JSON.stringify(result)} }));
  }
  true;`;
}

import { MOBILE_LOGIN_TIMEOUT_MS } from "@moviemo/types";

const appCallback = "com.myuceller.scenelog://auth/callback";
const statePattern = /^[a-f0-9]{32}$/;
const codePattern = /^[A-Za-z0-9_-]{16,256}$/;
const challengePattern = /^[A-Za-z0-9_-]{43}$/;

export type LoginRequest = { state: string; url: string; linkProvider?: "google" | "kakao" };
type LoginResult =
  | { state: string; status: "success"; code: string }
  | { state: string; status: "error" | "cancel" | "unsupported" | "timeout" };
type OpenBrowser = (url: string, redirect: string) => Promise<{ type: string; url?: string }>;

export function readLoginRequest(data: string): LoginRequest | null {
  if (data.length > 4096 || !data.includes('"social-login"')) return null;
  try {
    const request = JSON.parse(data);
    if (request?.type !== "social-login" || typeof request.state !== "string") return null;
    if (!statePattern.test(request.state) || typeof request.url !== "string") return null;
    if (request.linkProvider !== undefined) {
      if (request.linkProvider !== "kakao" && request.linkProvider !== "google") return null;
      return { state: request.state, url: request.url, linkProvider: request.linkProvider };
    }
    return { state: request.state, url: request.url };
  } catch {
    return null;
  }
}

function isAuthServer(address: URL, supabaseUrl?: string) {
  if (address.protocol !== "https:" || address.username || address.password || address.port || address.hash) return false;
  if (supabaseUrl) return address.origin === new URL(supabaseUrl).origin;
  return /^[a-z0-9-]+\.supabase\.co$/.test(address.hostname);
}

// linkIdentity는 로그인과 달리 Supabase가 발급한 제공자 동의 화면 주소를 반환한다.
function isIdentityLink(address: URL, provider: "google" | "kakao", supabaseUrl?: string) {
  const providerUrl = provider === "google"
    ? address.hostname === "accounts.google.com" && ["/o/oauth2/auth", "/o/oauth2/v2/auth"].includes(address.pathname)
    : address.hostname === "kauth.kakao.com" && address.pathname === "/oauth/authorize";
  if (!providerUrl || address.port) return false;
  const params = address.searchParams;
  for (const name of ["redirect_uri", "response_type", "client_id", "state"]) {
    if (!params.get(name) || params.getAll(name).length !== 1) return false;
  }
  if (params.get("response_type") !== "code") return false;
  const redirect = new URL(params.get("redirect_uri") ?? "");
  return isAuthServer(redirect, supabaseUrl) && redirect.pathname === "/auth/v1/callback" && !redirect.search;
}

function isAuthorizationUrl(request: LoginRequest, origin: string, supabaseUrl?: string) {
  const address = new URL(request.url);
  if (address.protocol !== "https:" || address.username || address.password || address.hash) return false;
  const callback = new URL("/auth/callback", origin);
  if (callback.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(callback.hostname)) return false;
  if (request.linkProvider) return isIdentityLink(address, request.linkProvider, supabaseUrl);
  if (address.pathname !== "/auth/v1/authorize" || !isAuthServer(address, supabaseUrl)) return false;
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

type LoginAttemptOptions = {
  origin: string;
  supabaseUrl?: string;
  openBrowser: OpenBrowser | null;
  dismissBrowser?: () => void;
  onResult: (result: LoginResult) => void;
};

// WebView가 대기를 끝낸 뒤에도 iOS 인증 창이 남으면 만료된 요청으로 계속 로그인하게 된다.
export function startLoginAttempt(request: LoginRequest, options: LoginAttemptOptions) {
  const { state } = request;
  const expiresAtMs = Date.now() + MOBILE_LOGIN_TIMEOUT_MS;
  let pending = true;
  const timeout = setTimeout(expire, MOBILE_LOGIN_TIMEOUT_MS);

  function cancel() {
    if (!pending) return;
    pending = false;
    clearTimeout(timeout);
    try {
      options.dismissBrowser?.();
    } catch {
      // 인증 창이 이미 닫혔더라도 만료 처리는 계속한다.
    }
  }

  function expire() {
    if (!pending) return;
    cancel();
    options.onResult({ state, status: "timeout" });
  }

  function checkExpiration() {
    if (Date.now() >= expiresAtMs) expire();
  }

  const login = openSocialLogin(request, options.origin, options.openBrowser, options.supabaseUrl);
  void login.then((result) => {
    if (!pending) return;
    pending = false;
    clearTimeout(timeout);
    options.onResult(Date.now() >= expiresAtMs ? { state, status: "timeout" } : result);
  });

  return { state, cancel, checkExpiration };
}

export function loginResultScript(origin: string, result: LoginResult) {
  return `if (location.origin === ${JSON.stringify(origin)}) {
    window.dispatchEvent(new CustomEvent("scenelog-auth-result", { detail: ${JSON.stringify(result)} }));
  }
  true;`;
}

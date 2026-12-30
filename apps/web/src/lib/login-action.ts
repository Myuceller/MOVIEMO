import type { ArchiveMovie } from "@/lib/archive-movies";
import type { ThemeKey } from "@/lib/scene-model";

export type PersonalFilter = "watched" | "watchlist";

export type PrintOptions = {
  title: string;
  mode: "rating" | "tier";
  theme: ThemeKey | "overall";
  sound: boolean;
};

export type LoginAction =
  | { kind: "pick-movie"; date?: string }
  | { kind: "record-movie" }
  | { kind: "bookmark"; movie: ArchiveMovie; query?: string; page?: number }
  | { kind: "filter"; filter: PersonalFilter; query: string }
  | { kind: "save-list"; listId: string; title: string }
  | { kind: "new-list" }
  | { kind: "saved-lists" }
  | { kind: "progress" }
  | { kind: "print"; options: PrintOptions }
  | { kind: "backup" };

export type LoginRequest = {
  action: LoginAction;
  route: string;
  expiresAt: number;
};

type ConfirmedRequest = LoginRequest & { userId: string };

const pendingKey = "moviemo.login.request";
const confirmedKey = "moviemo.login.confirmed";
const maxWaitMs = 15 * 60 * 1000;
export const loginActionReady = "moviemo:login-action-ready";
let inlineRequest: ConfirmedRequest | undefined;

// 영화 대화상자가 닫히면 movie 쿼리가 사라질 수 있다. 탭과 리스트 경로는 같아야 한다.
function routeOf(url: URL) {
  return url.pathname + url.hash;
}

export function createLoginRequest(action: LoginAction, url: URL): LoginRequest {
  return { action, route: routeOf(url), expiresAt: Date.now() + maxWaitMs };
}

// 영화 상세, 관람률, 저장한 리스트는 주소만 복원하면 된다.
function needsResume({ action }: LoginRequest) {
  return action.kind !== "record-movie" && action.kind !== "progress" && action.kind !== "saved-lists";
}

export function confirmInlineLogin(request: LoginRequest, userId: string) {
  cancelLoginRequest();
  if (!needsResume(request)) return;
  inlineRequest = { ...request, userId };
  window.dispatchEvent(new Event(loginActionReady));
}

// 소셜 로그인과 가입 메일에는 요청 번호만 보낸다. 저장 대상은 이 탭에만 남긴다.
export function prepareLoginCallback(callback: string, request?: LoginRequest) {
  cancelLoginRequest();
  if (!request || !needsResume(request)) return callback;
  try {
    const id = crypto.randomUUID();
    const url = new URL(callback);
    const fragment = new URLSearchParams(url.hash.slice(1));
    fragment.set("resume", id);
    url.hash = fragment.toString();
    sessionStorage.setItem(pendingKey, JSON.stringify({ id, request }));
    return url.href;
  } catch {
    return callback;
  }
}

export function finishLoginCallback(id: string | null, userId?: string) {
  if (!id) return;
  try {
    const raw = sessionStorage.getItem(pendingKey);
    if (!raw) return;
    const pending = JSON.parse(raw);
    if (pending.id !== id) return;
    sessionStorage.removeItem(pendingKey);
    if (!userId || pending.request.expiresAt <= Date.now()) return;
    sessionStorage.setItem(confirmedKey, JSON.stringify({ ...pending.request, userId }));
  } catch {
    // 저장소를 쓸 수 없어도 인증 자체는 계속한다.
  }
}

export function cancelLoginRequest() {
  inlineRequest = undefined;
  try {
    sessionStorage.removeItem(pendingKey);
    sessionStorage.removeItem(confirmedKey);
  } catch {
    // 세션 저장소가 차단된 환경에서도 창을 닫을 수 있다.
  }
}

export function takeLoginAction(userId: string, url: URL, kind: LoginAction["kind"]): LoginAction | undefined {
  let request = inlineRequest;
  try {
    const raw = sessionStorage.getItem(confirmedKey);
    if (!request && raw) request = JSON.parse(raw);
  } catch {
    // 같은 화면에서 끝난 이메일 로그인은 메모리만으로 이어간다.
  }
  if (!request) return;
  if (request.userId !== userId || request.route !== routeOf(url) || !(request.expiresAt > Date.now())) {
    cancelLoginRequest();
    return;
  }
  if (request.action?.kind !== kind) return;
  // 실제 요청을 보내기 전에 비워서 새로고침이나 중복 렌더링으로 저장을 반복하지 않는다.
  cancelLoginRequest();
  return request.action;
}

import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import {
  cancelLoginRequest,
  confirmInlineLogin,
  createLoginRequest,
  finishLoginCallback,
  prepareLoginCallback,
  takeLoginAction,
} from "../src/lib/login-action";
import { authCallbackUrl, loginHref, safeAuthReturnPath } from "../src/lib/supabase/auth-return-path";

const listUrl = new URL("https://moviemo.example/app#lists/bong-joon-ho");
const saveList = { kind: "save-list", listId: "bong-joon-ho", title: "봉준호 감독의 영화들" } as const;
const callback = authCallbackUrl(listUrl);

function setUpTab(context: TestContext) {
  const storage = new Map<string, string>();
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: new EventTarget() });
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
  });
  context.after(() => {
    cancelLoginRequest();
    if (previousStorage) Object.defineProperty(globalThis, "sessionStorage", previousStorage);
    else Reflect.deleteProperty(globalThis, "sessionStorage");
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
  });
  return storage;
}

test("공개 감독과 시상 부문에서 시작한 로그인은 원래 주소로 복귀한다", () => {
  for (const path of ["/directors/bong-joon-ho", "/awards/oscars-adapted"]) {
    for (const start of [path, loginHref(path)]) {
      const url = new URL(authCallbackUrl(new URL(start, listUrl)));
      assert.equal(new URLSearchParams(url.hash.slice(1)).get("next"), path);
    }
  }
  for (const path of ["//directors/other", "/directors/../app", "/awards/abc/sub", "/awards/%2f%2fexample.org"]) {
    assert.equal(safeAuthReturnPath(path), "/app");
  }
});

function startListLogin() {
  const url = new URL(prepareLoginCallback(callback, createLoginRequest(saveList, listUrl)));
  const fragment = new URLSearchParams(url.hash.slice(1));
  assert.equal(fragment.get("next"), "/app#lists/bong-joon-ho");
  assert.ok(!url.search && !url.hash.includes(encodeURIComponent(saveList.title)));
  const id = fragment.get("resume");
  assert.ok(id);
  return id;
}

test("같은 탭에서 시작한 인증이 성공해야 해당 리스트 저장을 한 번만 이어간다", context => {
  const storage = setUpTab(context);
  const id = startListLogin();
  finishLoginCallback("different-request", "member");
  assert.equal(takeLoginAction("member", listUrl, "save-list"), undefined);
  finishLoginCallback(id, "member");
  assert.equal(takeLoginAction("member", listUrl, "bookmark"), undefined);
  assert.deepEqual(takeLoginAction("member", listUrl, "save-list"), saveList);
  finishLoginCallback(id, "member");
  assert.equal(takeLoginAction("member", listUrl, "save-list"), undefined);
  assert.equal(storage.size, 0);
});

test("취소·실패·다시 시작한 로그인으로 이전 작업을 실행하지 않는다", context => {
  setUpTab(context);
  const cancelled = startListLogin();
  cancelLoginRequest();
  finishLoginCallback(cancelled, "member");
  const failed = startListLogin();
  finishLoginCallback(failed);
  finishLoginCallback(failed, "member");
  assert.equal(takeLoginAction("member", listUrl, "save-list"), undefined);
  const earlier = startListLogin();
  assert.equal(prepareLoginCallback(callback), callback);
  finishLoginCallback(earlier, "member");
  assert.equal(takeLoginAction("member", listUrl, "save-list"), undefined);
});

test("로그인한 회원이나 대상 화면이 달라지거나 시간이 지나면 저장 요청을 버린다", context => {
  setUpTab(context);
  const request = createLoginRequest(saveList, listUrl);
  confirmInlineLogin(request, "member");
  assert.equal(takeLoginAction("other", listUrl, "save-list"), undefined);
  assert.equal(takeLoginAction("member", listUrl, "save-list"), undefined);
  finishLoginCallback(startListLogin(), "member");
  const otherList = new URL("/app#lists/cannes", listUrl);
  assert.equal(takeLoginAction("member", otherList, "save-list"), undefined);
  assert.equal(takeLoginAction("member", listUrl, "save-list"), undefined);
  confirmInlineLogin({ ...request, expiresAt: Date.now() - 1 }, "member");
  assert.equal(takeLoginAction("member", listUrl, "save-list"), undefined);
});

test("일지에서 고른 날짜를 같은 화면의 영화 선택기로 전달한다", context => {
  setUpTab(context);
  const diary = new URL("/app?month=2026-05#diary", listUrl);
  const action = { kind: "pick-movie", date: "2026-05-12" } as const;
  confirmInlineLogin(createLoginRequest(action, diary), "member");
  assert.deepEqual(takeLoginAction("member", diary, "pick-movie"), action);
  assert.equal(takeLoginAction("member", diary, "pick-movie"), undefined);
});

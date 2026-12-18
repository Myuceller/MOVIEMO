import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import {
  APP_HOME_PATH, isWorkspaceSource, publicLinkScript, publicPath, readFigureEvent, readPublicLink, readServerOrigin, resolveLink,
} from "../src/navigation";

const origin = "https://scenelog.example";

test("Android 출처와 iOS 문서 주소에서만 3D·로그인 메시지를 받는다", () => {
  assert.equal(isWorkspaceSource(origin, origin), true);
  assert.equal(isWorkspaceSource(origin + "/app#discover", origin), true);
  assert.equal(isWorkspaceSource(origin + "/login?next=%2Fapp", origin), true);
  for (const address of ["", "/app", origin + ".other.example", origin + "@other.example", origin + ":444"]) {
    assert.equal(isWorkspaceSource(address, origin), false);
  }
});

test("서버 설정에서 경로와 쿼리를 제외하고, 비어 있으면 운영 주소를 사용한다", () => {
  assert.equal(readServerOrigin(undefined), "https://scenelog-nine.vercel.app");
  assert.equal(readServerOrigin("   "), "https://scenelog-nine.vercel.app");
  assert.equal(readServerOrigin(" https://scenelog.example:443/api?query=영화#app "), origin);
  assert.equal(readServerOrigin("http://10.0.2.2:3000/"), "http://10.0.2.2:3000");
});

test("잘못된 서버 주소와 자격 증명이 붙은 주소를 거부한다", () => {
  for (const address of [
    "scenelog.example",
    "//scenelog.example",
    "file:///films",
    "javascript:void(0)",
    "https://user:password@scenelog.example",
    "https://scenelog.example@other.example",
  ]) {
    assert.equal(readServerOrigin(address), null, address);
  }
});

test("Expo 개발 중에는 로컬 웹을 사용하고 명시한 서버 주소가 있으면 우선한다", () => {
  assert.equal(readServerOrigin(undefined, "192.168.0.10:8081"), "http://192.168.0.10:3000");
  assert.equal(readServerOrigin("", "localhost:8190"), "http://localhost:3000");
  assert.equal(readServerOrigin(origin, "localhost:8081"), origin);
});

test("앱 시작과 홈 링크는 바로 작업 화면을 열고 이전 탭 주소도 랜딩을 거치지 않는다", () => {
  assert.equal(APP_HOME_PATH, "/app");
  assert.equal(publicPath(new URL("/", origin)), APP_HOME_PATH);
  assert.equal(publicPath(new URL("/#diary", origin)), "/app#diary");
  assert.equal(publicPath(new URL("/#faq", origin)), APP_HOME_PATH);
  assert.equal(publicPath(new URL(APP_HOME_PATH, origin)), null);
});

test("영화 목록·상세는 네이티브로 열고 검색 조건과 페이지를 유지한다", () => {
  const films = "/films?query=%EC%98%81%ED%99%94%20%26%20TV&page=2";
  for (const path of ["/films", films, "/movies/157336", "/movies/42?from=films"]) {
    assert.equal(publicPath(new URL(path, origin)), path);
  }
});

test("웹에서 누른 홈과 영화 링크만 앱이 한 번씩 처리하고 로그인과 탭 전환은 웹에 둔다", () => {
  const messages: string[] = [];
  const window = {
    location: new URL(APP_HOME_PATH, origin),
    ReactNativeWebView: { postMessage: (message: string) => messages.push(message) },
  };
  let link = new URL("/", origin);
  const document = Object.assign(new EventTarget(), {
    closest: () => Object.assign(link, { hasAttribute: () => false }),
  });
  const context = { window, document };
  runInNewContext(publicLinkScript, context);
  runInNewContext(publicLinkScript, context);

  function tap(href: string, metaKey = false) {
    link = new URL(href, origin);
    const event = Object.assign(new Event("click", { cancelable: true }), { button: 0, metaKey });
    document.dispatchEvent(event);
    return event.defaultPrevented;
  }

  assert.equal(tap("/"), true);
  assert.equal(tap("/films?query=star&page=2"), true);
  assert.equal(tap("/movies/42"), true);
  assert.equal(tap("/login"), false);
  assert.equal(tap("/app#collection"), false);
  assert.equal(tap("/community"), false);
  assert.equal(tap("/films", true), false);
  assert.equal(tap("https://other.example/films"), false);
  assert.deepEqual(messages.map(message => readPublicLink(message, origin)), [
    APP_HOME_PATH,
    "/films?query=star&page=2",
    "/movies/42",
  ]);
});

test("앱은 출처나 경로가 맞지 않는 링크 메시지를 무시한다", () => {
  for (const address of ["https://other.example/films", "javascript:void(0)", "/login", "/app", "/movies/0"]) {
    assert.equal(readPublicLink(`native-link:${address}`, origin), null);
  }
  assert.equal(readPublicLink("social-login", origin), null);
});

test("기존 탭 링크, 인증, 기록 작성과 유효하지 않은 영화 경로는 웹에 남긴다", () => {
  for (const path of [
    "/app#diary",
    "/app?movie=42&action=record#discover",
    "/auth/callback?code=123#next=%2Fapp%23collection",
    "/login",
    "/community",
    "/movies/0",
    "/movies/042",
    "/movies/42/watch-providers",
    "/films/other",
  ]) {
    assert.equal(publicPath(new URL(path, origin)), null, path);
  }
});

test("같은 출처의 상대·절대 링크는 쿼리와 해시를 보존한다", () => {
  const path = "/app?collection=tier&guestDraft=123#collection";
  for (const address of [path, origin + path]) {
    const link = resolveLink(address, origin);
    assert.equal(link.type, "internal");
    assert.equal(link.url.href, origin + path);
  }
  assert.equal(resolveLink("/films", "http://localhost:3000").type, "internal");
});

test("다른 호스트나 포트의 HTTPS 링크는 내부 영화 경로와 구분한다", () => {
  for (const address of [
    "https://scenelog.example.other.example/movies/42",
    "https://scenelog.example:8443/films",
    "//other.example/films",
    "https://www.youtube.com/results?search_query=scene",
  ]) {
    const link = resolveLink(address, origin);
    assert.equal(link.type, "external", address);
    assert.equal(link.url.href, new URL(address, origin).href);
  }
});

test("스크립트·파일·외부 HTTP·사용자 정보가 포함된 링크는 브라우저에도 전달하지 않는다", () => {
  for (const address of [
    "javascript:alert(1)",
    "data:text/plain,hello",
    "file:///films",
    "blob:https://scenelog.example/id",
    "intent://movies/42",
    "http://scenelog.example/films",
    "https://user@scenelog.example/films",
    "https://scenelog.example:secret@other.example/films",
    "https://[bad-host",
  ]) {
    assert.deepEqual(resolveLink(address, origin), { type: "blocked" }, address);
  }
});

const id = "1766000000000-0.125";
const stage = { type: "stage", id, viewport: 800, left: 16, top: -100, width: 768, height: 480 };

test("화면 너비에 맞춰 피규어의 위치와 크기를 조정하고 스크롤로 생긴 음수 위치를 유지한다", () => {
  assert.deepEqual(readFigureEvent(JSON.stringify(stage), 400), {
    type: "stage",
    id,
    stage: { id, visible: true, left: 8, top: -50, width: 384, height: 240 },
  });
  assert.deepEqual(readFigureEvent(JSON.stringify(stage), 1200), {
    type: "stage",
    id,
    stage: { id, visible: true, left: 24, top: -150, width: 1152, height: 720 },
  });
});

test("동작 신호와 이미 정규화된 시선 좌표는 화면 배율과 무관하다", () => {
  for (const type of ["glasses", "pause", "release", "dispose"]) {
    assert.deepEqual(readFigureEvent(JSON.stringify({ type, id }), 400), { type, id });
  }
  const look = { type: "look", id, x: -0.4, y: 1.2 };
  assert.deepEqual(readFigureEvent(JSON.stringify(look), 400), look);
});

test("기기 너비나 웹 화면 너비가 잘못되면 비정상적인 배율로 확대하지 않는다", () => {
  for (const viewWidth of [NaN, Infinity, -400, 0]) {
    assert.equal(readFigureEvent(JSON.stringify(stage), viewWidth), null);
  }
  const tinyViewport = { ...stage, viewport: 1e-28, width: 1, height: 1e-28, left: 0, top: 0 };
  assert.equal(readFigureEvent(JSON.stringify(tinyViewport), 400), null);
  const oversizedStage = { ...stage, viewport: 1, width: 2, height: 1, left: 0, top: 0 };
  assert.equal(readFigureEvent(JSON.stringify(oversizedStage), 400), null);
});

test("파싱 실패, 알 수 없는 동작, 잘못된 ID와 시선 좌표, 너무 긴 메시지는 무시한다", () => {
  for (const message of [
    "{",
    "null",
    "[]",
    JSON.stringify({ type: "unknown", id }),
    JSON.stringify({ type: "pause" }),
    JSON.stringify({ type: "pause", id: 123 }),
    JSON.stringify({ type: "pause", id: "1-script" }),
    JSON.stringify({ type: "pause", id: "1".repeat(61) }),
    JSON.stringify({ type: "look", id, x: 0 }),
    JSON.stringify({ type: "look", id, x: "1", y: 1 }),
    '{"type":"look","id":"1","x":1e999,"y":0}',
    JSON.stringify({ type: "dispose", id, extra: "x".repeat(1024) }),
  ]) {
    assert.equal(readFigureEvent(message, 400), null);
  }
});

test("누락되거나 범위를 벗어난 피규어 영역은 그리지 않는다", () => {
  for (const invalidFields of [
    { viewport: 0 },
    { viewport: -800 },
    { width: undefined },
    { height: "480" },
    { width: 79 },
    { height: 79 },
    { height: 2401 },
    { width: 804 },
    { left: -801 },
    { top: 6001 },
  ]) {
    const message = JSON.stringify({ ...stage, ...invalidFields });
    assert.equal(readFigureEvent(message, 400), null, message);
  }
});

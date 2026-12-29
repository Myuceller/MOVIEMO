import assert from "node:assert/strict";
import { test } from "node:test";
import { readServerOrigin } from "../src/navigation";

const origin = "https://scenelog.example";

test("서버 설정에서 경로와 쿼리를 제외하고, 비어 있으면 운영 주소를 사용한다", () => {
  assert.equal(readServerOrigin(undefined), "https://moviemo.app");
  assert.equal(readServerOrigin("   "), "https://moviemo.app");
  assert.equal(readServerOrigin(" https://scenelog.example:443/api?query=영화#app "), origin);
  assert.equal(readServerOrigin("http://10.0.2.2:3000/"), null);
  assert.equal(readServerOrigin("http://app.example"), null);
});

test("서명용 앱은 명시적인 HTTPS 주소를 요구하며 내부 배포 앱은 알려진 운영 주소를 거부한다", () => {
  const production = "https://moviemo.app";
  for (const channel of ["preview", "production"]) {
    assert.equal(readServerOrigin(undefined, undefined, channel), null);
    assert.equal(readServerOrigin("http://localhost:3000", "localhost", channel), null);
  }
  for (const address of [
    production,
    "https://www.moviemo.app",
    "https://MOVIEMO.APP.:443/api",
    "https://moviemo-app.vercel.app",
    "https://scenelog-nine.vercel.app",
  ]) {
    assert.equal(readServerOrigin(address, undefined, "preview"), null, address);
  }
  assert.equal(readServerOrigin(origin, undefined, "preview"), origin);
  assert.equal(readServerOrigin(production, undefined, "production"), production);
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
  assert.equal(readServerOrigin("http://10.0.2.2:3000/", "10.0.2.2"), "http://10.0.2.2:3000");
  assert.equal(readServerOrigin(undefined, "192.168.0.10:8081"), "http://192.168.0.10:3000");
  assert.equal(readServerOrigin("", "localhost:8190"), "http://localhost:3000");
  assert.equal(readServerOrigin(origin, "localhost:8081"), origin);
});

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { getPlaceholders, inspectSource } from "./source.mjs";
import domain from "@moviemo/domain";
import support from "@moviemo/domain/support";

const catalogPath = "packages/i18n/src/en.json";
const sourceFolders = ["apps/web/src", "apps/mobile/src", "packages/api-client/src", "packages/domain/src"];

function collectMessages(file, messages) {
  const source = readFileSync(file, "utf8");
  if (!/[가-힣]/.test(source) && !/\b(?:t|defineMessage)\s*\(/.test(source)) return;
  const result = inspectSource(file, source);
  for (const message of result.messages) messages.add(message);
  for (const problem of result.problems) {
    console.error(problem);
    process.exitCode = 1;
  }
}

// 코드에 리터럴로 나타나지 않는 미리 정의된 목록만 읽는다. 회원이 작성한 데이터는 대상이 아니다.
function collectCatalogLabels(messages) {
  for (const genre of domain.TMDB_MOVIE_GENRES) messages.add(genre.name);
  for (const theme of domain.themes) messages.add(theme.label);
  for (const item of domain.achievements) {
    messages.add(item.title);
    messages.add(item.condition);
    messages.add(item.description);
    if (item.ornament) messages.add(item.ornament.label);
  }
  for (const topic of support.supportTopics) {
    messages.add(topic.title);
    messages.add(topic.description);
    messages.add(topic.link.label);
    messages.add(topic.action);
    for (const prompt of topic.prompts) messages.add(prompt);
  }
}

function extractMessages() {
  const messages = new Set();
  collectCatalogLabels(messages);
  collectMessages("apps/mobile/App.tsx", messages);
  for (const folder of sourceFolders) {
    for (const file of readdirSync(folder, { recursive: true })) {
      if (/\.tsx?$/.test(file)) collectMessages(join(folder, file), messages);
    }
  }
  return messages;
}

const catalog = JSON.parse(readFileSync(catalogPath, "utf8"));
const messages = extractMessages();
const missing = [...messages].filter(source => !Object.hasOwn(catalog, source));

if (process.argv.includes("--write")) {
  // 동적 메뉴·서버 오류 문구는 호출부에서 원문을 알 수 없으므로 기존 번역은 자동 삭제하지 않는다.
  for (const source of missing) catalog[source] = "";
  const sorted = Object.fromEntries(Object.keys(catalog).sort().map(key => [key, catalog[key]]));
  writeFileSync(catalogPath, JSON.stringify(sorted, null, 2) + "\n");
  console.log(`새 문구 ${missing.length}개를 ${catalogPath}에 추가했습니다.`);
} else {
  for (const source of missing) {
    console.error("추출 필요", source);
    process.exitCode = 1;
  }
  for (const [source, translation] of Object.entries(catalog)) {
    try {
      if (!translation.trim()) throw new Error("영어 번역이 비어 있습니다.");
      const expected = getPlaceholders(source, "ko").join(", ");
      const actual = getPlaceholders(translation, "en").join(", ");
      if (expected !== actual) throw new Error(`변수가 다릅니다. 원문 [${expected}] 번역 [${actual}]`);
    } catch (error) {
      console.error(source, error.message);
      process.exitCode = 1;
    }
  }
  console.log(`코드에서 추출한 문구 ${messages.size}개와 영어 번역 ${Object.keys(catalog).length}개를 확인했습니다.`);
}

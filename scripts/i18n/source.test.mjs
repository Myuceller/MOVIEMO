import assert from "node:assert/strict";
import { test } from "node:test";
import { getPlaceholders, inspectSource } from "./source.mjs";

test("서버 화면과 앱의 정적 문구만 모으고 같은 문구를 한 번만 등록한다", () => {
  const result = inspectSource("page.tsx", `
    const { t } = await getServerI18n();
    const title = defineMessage("영화 검색");
    return <div>{t(title)}{t("영화 검색")}{t("별점 {score}점", { score })}{member.review}</div>;
  `);
  assert.deepEqual([...result.messages], ["영화 검색", "별점 {score}점"]);
  assert.deepEqual(result.problems, []);
});

test("번역 표시를 빠뜨린 JSX 본문, 입력 안내, 스크린 리더 문구를 찾는다", () => {
  const result = inspectSource("form.tsx", `
    <div>
      <button>기록 저장</button>
      <input placeholder="이메일 주소" />
      <Text accessibilityLabel={"리뷰 삭제"} />
      <span lang="ko">편</span>
      <MenuItem value="영화" />
    </div>
  `);
  assert.equal(result.problems.length, 3);
  assert.match(result.problems[0], /form.tsx:3 .*기록 저장/);
  assert.match(result.problems[1], /이메일 주소/);
  assert.match(result.problems[2], /리뷰 삭제/);
});

test("중첩된 복수형 속 변수와 호출할 때 빠뜨린 변수를 확인한다", () => {
  const plural = "{count, plural, one {{title}} other {{title} and # others}}";
  assert.deepEqual(getPlaceholders(plural, "en"), ["count", "title"]);
  const result = inspectSource("card.tsx", `
    t("{title} 외 {count}편", { title });
    t("검색어 {query}");
    t("{count}편", values);
  `);
  assert.equal(result.problems.length, 2);
  assert.match(result.problems[0], /count/);
  assert.match(result.problems[1], /query/);
});

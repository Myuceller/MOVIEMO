import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { movies } from "../src/data/movies";
import { normalizeMovie } from "../src/lib/archive-movies";
import {
  clearNewFilmListDraft,
  hasFilmListDraftChanges,
  readNewFilmListDraft,
  saveNewFilmListDraft,
} from "../src/lib/film-list-draft";
import type { FilmListContent } from "../src/types/film-list";

const draft: FilmListContent = {
  title: "",
  description: "  비 오는 날에 볼 영화  ",
  visibility: "friends",
  items: [
    { movie: normalizeMovie(movies[0]), note: "음악이 좋아요." },
    { movie: normalizeMovie(movies[1]), note: "" },
  ],
};

function mockTabStorage(context: TestContext) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  const entries = new Map<string, string>();
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => entries.set(key, value),
      removeItem: (key: string) => entries.delete(key),
    },
  });
  context.after(() => {
    if (original) Object.defineProperty(globalThis, "sessionStorage", original);
    else Reflect.deleteProperty(globalThis, "sessionStorage");
  });
  return entries;
}

test("제목과 소개, 공개 범위, 영화 구성과 메모 변경을 감지하고 원래 상태로 되돌리면 해제한다", () => {
  const [first, second] = draft.items;
  const changes: Partial<FilmListContent>[] = [
    { title: "감성 충만" },
    { description: "" },
    { visibility: "private" },
    { items: [first] },
    { items: [second, first] },
    { items: [{ ...first, note: "수정한 메모" }, second] },
  ];
  for (const change of changes) {
    assert.equal(hasFilmListDraftChanges(draft, { ...draft, ...change }), true);
  }
  assert.equal(hasFilmListDraftChanges(draft, structuredClone(draft)), false);
});

test("같은 탭의 계정별 새 리스트를 복구하고 저장이나 폐기 시 해당 계정 초안만 지운다", context => {
  mockTabStorage(context);
  assert.equal(saveNewFilmListDraft("owner", draft), true);
  assert.deepEqual(readNewFilmListDraft("owner"), draft);
  assert.equal(readNewFilmListDraft("owner-2"), null);
  assert.equal(readNewFilmListDraft(""), null);
  assert.equal(saveNewFilmListDraft("", draft), false);
  const otherDraft = { ...draft, title: "다른 계정" };
  saveNewFilmListDraft("owner-2", otherDraft);
  clearNewFilmListDraft("owner");
  assert.equal(readNewFilmListDraft("owner"), null);
  assert.deepEqual(readNewFilmListDraft("owner-2"), otherDraft);
});

test("손상된 영화와 잘못된 JSON은 불러오지 않고 브라우저 저장소가 차단돼도 예외가 나지 않는다", context => {
  const storage = mockTabStorage(context);
  saveNewFilmListDraft("owner", draft);
  const [key] = storage.keys();
  storage.set(key, JSON.stringify({ ...draft, items: [{ movie: {}, note: "" }] }));
  assert.equal(readNewFilmListDraft("owner"), null);
  storage.set(key, "{");
  assert.equal(readNewFilmListDraft("owner"), null);

  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    get() { throw new Error("storage blocked"); },
  });
  assert.equal(readNewFilmListDraft("owner"), null);
  assert.equal(saveNewFilmListDraft("owner", draft), false);
  assert.doesNotThrow(() => clearNewFilmListDraft("owner"));
});

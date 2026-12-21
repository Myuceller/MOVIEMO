import assert from "node:assert/strict";
import test from "node:test";
import { createAccountJournalStore, journalStorageKey } from "../src/lib/account-journals";
import { createJournal } from "../src/lib/journal-model";

function memoryStorage() {
  const data = new Map<string, string>();
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } };
}

test("journals ignore demo storage and remain isolated across sign-ins", () => {
  const storage = memoryStorage();
  storage.setItem("scenelog.archive.v1", JSON.stringify({ userId: "gamja", journals: { gamja: { 2026: createJournal(2026) } } }));
  const first = createAccountJournalStore("account-one", () => storage);
  assert.deepEqual(first.getSnapshot().books, {});
  assert.equal(first.save(createJournal(2026)), true);
  const second = createAccountJournalStore("account-two", () => storage);
  assert.deepEqual(second.getSnapshot().books, {});
  const signedBackIn = createAccountJournalStore("account-one", () => storage);
  assert.equal(signedBackIn.getSnapshot().books[2026].year, 2026);
});

test("기존 일지에 새 연도를 추가해도 계정별 기록이 보존되고 최신 키를 먼저 읽는다", () => {
  const storage = memoryStorage();
  const previousKey = "scenelog.journals.v1:account-one";
  const currentKey = "moviemo.journals.v1:account-one";
  const previousBooks = { 2025: createJournal(2025) };
  storage.setItem(previousKey, JSON.stringify(previousBooks));
  const journals = createAccountJournalStore("account-one", () => storage);
  assert.deepEqual(journals.getSnapshot().books, previousBooks);
  assert.equal(storage.getItem(currentKey), null);
  assert.deepEqual(createAccountJournalStore("other", () => storage).getSnapshot().books, {});
  assert.equal(journals.save(createJournal(2026)), true);
  assert.ok(storage.getItem(currentKey));
  journals.refresh();
  assert.deepEqual(Object.keys(journals.getSnapshot().books), ["2025", "2026"]);

  storage.setItem(currentKey, "broken");
  journals.refresh();
  assert.equal(journals.getSnapshot().storageError, true);
  assert.equal(journals.save(createJournal(2027)), false);
  assert.equal(storage.getItem(previousKey), JSON.stringify(previousBooks));
});

test("unreadable journals and failed writes do not report successful persistence", () => {
  const storage = memoryStorage();
  storage.setItem(journalStorageKey("account-one"), "broken");
  const store = createAccountJournalStore("account-one", () => storage);
  assert.equal(store.getSnapshot().storageError, true);
  assert.equal(store.save(createJournal(2026)), false);
  assert.equal(storage.getItem(journalStorageKey("account-one")), "broken");
  const unavailable = createAccountJournalStore("account-two", () => ({ getItem: () => null, setItem: () => { throw new Error("Quota exceeded"); } }));
  assert.equal(unavailable.save(createJournal(2026)), false);
  assert.deepEqual(unavailable.getSnapshot().books, {});
});

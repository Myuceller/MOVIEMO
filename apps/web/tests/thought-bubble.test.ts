import assert from "node:assert/strict";
import { test } from "node:test";
import { formatThoughtSeen, isThoughtDue, markThought, parseThoughtSeen, thoughtSlot } from "../src/lib/thought-bubble";

// 2026-12-18 is a Friday. Korea is UTC+9.
const fridayNoon = new Date("2026-12-18T03:00:00Z");
const fridayEvening = new Date("2026-12-18T09:00:00Z");
const thursdayEvening = new Date("2026-12-17T11:00:00Z");

test("slots use Korean time and mark Friday and Saturday evenings", () => {
  assert.deepEqual(thoughtSlot(fridayNoon), { day: "2026-12-18", weekendEvening: false });
  assert.deepEqual(thoughtSlot(fridayEvening), { day: "2026-12-18", weekendEvening: true });
  assert.equal(thoughtSlot(thursdayEvening).weekendEvening, false);
  assert.equal(thoughtSlot(new Date("2026-12-17T15:30:00Z")).day, "2026-12-18");
});

test("once a day, and once more on a weekend evening", () => {
  let seen = parseThoughtSeen("");
  assert.equal(isThoughtDue(thoughtSlot(fridayNoon), seen), true);
  seen = markThought(thoughtSlot(fridayNoon), seen);
  assert.equal(isThoughtDue(thoughtSlot(fridayNoon), seen), false);
  assert.equal(isThoughtDue(thoughtSlot(fridayEvening), seen), true);
  seen = markThought(thoughtSlot(fridayEvening), seen);
  assert.equal(isThoughtDue(thoughtSlot(fridayEvening), seen), false);
  assert.deepEqual(parseThoughtSeen(formatThoughtSeen(seen)), seen);
});

test("a first visit in the evening uses up both chances", () => {
  const seen = markThought(thoughtSlot(fridayEvening), parseThoughtSeen(""));
  assert.equal(isThoughtDue(thoughtSlot(fridayEvening), seen), false);
});

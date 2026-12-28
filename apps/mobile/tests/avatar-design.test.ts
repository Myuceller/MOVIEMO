import assert from "node:assert/strict";
import { test } from "node:test";
import { findAchievement } from "@moviemo/domain";
import { avatarDesign, avatarDuration, avatarPulses } from "../src/social/avatar-design";

test("공포 칭호는 초기 테두리부터 동·은·금 후광과 왕관까지 단계별로 구분한다", () => {
  const levels = [3, 5, 10, 50, 100].map(count => avatarDesign(findAchievement(`horror-${count}`), 72));
  assert.deepEqual(levels.map(level => level.frame), ["dashed", "diamond", "double", "laurel", "royal"]);
  assert.deepEqual(levels.map(level => level.finish?.glow), [undefined, undefined, "#cc8a4b", "#9ebbd5", "#e7b52c"]);
  assert.deepEqual(levels.map(level => level.hasLaurel), [false, false, false, true, true]);
  assert.deepEqual(levels.map(level => level.isRoyal), [false, false, false, false, true]);
});

test("티켓과 웃음 배지의 기본 기울기, 달력의 흰 바탕과 황금 누적 관람 숫자를 유지한다", () => {
  assert.equal(avatarDesign(findAchievement("first-seat"), 34).rotation, 10);
  assert.equal(avatarDesign(findAchievement("comedy-10"), 34).rotation, -12);
  assert.equal(avatarDesign(findAchievement("calendar-10"), 72).badgeColor, "#ffffff");
  const movieTitle = findAchievement("movies-1500");
  assert.equal(movieTitle.ornament?.symbol, undefined);
  assert.equal(movieTitle.mark, "1.5K");
  const small = avatarDesign(movieTitle, 34);
  const preview = avatarDesign(movieTitle, 96);
  assert.ok(preview.markSize > small.markSize);
  assert.equal(small.finish?.glow, preview.finish?.glow);
  assert.equal(small.isRoyal, true);
});

test("웹처럼 배지, 보조 심볼, 별빛, 후광이 시차를 두고 세 번만 움직인다", () => {
  for (const pulse of Object.values(avatarPulses)) {
    assert.equal(pulse.inputRange.length, pulse.outputRange.length);
    assert.ok(pulse.inputRange.every((time, index, times) => index === 0 || time > times[index - 1]));
    assert.equal(pulse.outputRange[0], 0);
    assert.equal(pulse.outputRange.at(-1), 0);
    assert.equal(pulse.outputRange.filter(value => value === 1).length, 3);
  }
  const firstPeaks = Object.values(avatarPulses).map(pulse => pulse.inputRange[pulse.outputRange.indexOf(1)]);
  assert.deepEqual(firstPeaks, [900, 1100, 1600, 2000]);
  assert.equal(avatarDuration(false), 5600);
  assert.equal(avatarDuration(true), 12000);
});

import type { AchievementDefinition, AvatarMetal } from "@moviemo/domain";

// 웹의 user-avatar.module.css와 동일한 금속별 테두리, 배지, 후광 색상.
const finishes = {
  bronze: {
    ring: "linear-gradient(135deg, #8c4c29, #edc6a4 32%, #bd824f 60%, #8c4c29)",
    badge: "linear-gradient(135deg, #8f4e29, #d9a475 60%, #a5683a)",
    rim: "#b77946", outline: "#f7e5d6", ink: "#fff9f2", border: "#f9e6d3",
    glow: "#cc8a4b", highlight: "#f6d1a2",
  },
  silver: {
    ring: "linear-gradient(135deg, #667789, #f4f8fc 30%, #a5b4c2 55%, #e7eef5 75%, #6c7c8e)",
    badge: "linear-gradient(135deg, #788b9f, #e8f0f7 55%, #a4b6c8)",
    rim: "#a2b0bf", outline: "#edf2f7", ink: "#34485c", border: "#eff5fa",
    glow: "#9ebbd5", highlight: "#edf7ff",
  },
  gold: {
    ring: "linear-gradient(135deg, #a66a08, #fff3ae 28%, #db9f22 52%, #fff8c9 72%, #a86c09)",
    badge: "linear-gradient(135deg, #88600e, #e5b63f 45%, #fff2a6 70%, #bb8515)",
    rim: "#dfb442", outline: "#fff4ca", ink: "#503500", border: "#fff3b5",
    glow: "#e7b52c", highlight: "#fff0a5",
  },
} satisfies Record<AvatarMetal, object>;

export function avatarDesign(title: AchievementDefinition, size: number) {
  const { ornament, effect } = title;
  const metal = ornament?.metal;
  const frame = ornament?.frame ?? "simple";
  const accent = ornament?.color ?? title.color;
  const finish = metal ? finishes[metal] : undefined;
  const isLarge = size >= 60;
  const isCalendar = effect === "calendar";
  const isRoyal = frame === "royal";
  const isPaleBadge = isCalendar || isRoyal;
  const badgeSize = isLarge ? 30 : Math.max(17, Math.round(size * 0.46));
  const badgeInk = finish?.ink ?? (isPaleBadge ? accent : "#ffffff");
  const badgeColor = isPaleBadge ? "#ffffff" : accent;
  const badgeBorder = finish?.border ?? (isPaleBadge ? accent : "#ffffff");
  const rotation = effect === "ticket" ? 10 : effect === "laugh" ? -12 : 0;
  const markSize = Math.round(badgeSize * (metal === "gold" ? 0.4 : 0.51));
  const echo = effect === "laugh" ? "ㅋ" : effect === "heart" ? "♡" : "✦";
  return {
    accent, finish, frame, isRoyal, isCalendar, isLarge, badgeSize, badgeInk, badgeColor,
    badgeBorder, rotation, markSize, echo, hasLaurel: isRoyal || frame === "laurel",
    echoColor: metal === "gold" ? "#ce971b" : accent,
  };
}

// 하나의 네이티브 시간축을 공유한다. 각각 세 번 반복한 뒤 원래 위치와 크기로 돌아간다.
function pulse(durationMs: number, delayMs: number) {
  const inputRange = [0];
  const outputRange = [0];
  if (delayMs > 0) {
    inputRange.push(delayMs);
    outputRange.push(0);
  }
  const samplesPerCycle = 16;
  for (let step = 1; step <= 3 * samplesPerCycle; step++) {
    const cycles = step / samplesPerCycle;
    inputRange.push(delayMs + durationMs * cycles);
    outputRange.push((1 - Math.cos(2 * Math.PI * cycles)) / 2);
  }
  return { inputRange, outputRange, extrapolate: "clamp" as const };
}

export const avatarPulses = {
  badge: pulse(1800, 0),
  echo: pulse(1800, 200),
  glint: pulse(2400, 400),
  aura: pulse(4000, 0),
};

export function avatarDuration(hasMetal: boolean) {
  const lastPulse = hasMetal ? avatarPulses.aura : avatarPulses.echo;
  return lastPulse.inputRange[lastPulse.inputRange.length - 1];
}

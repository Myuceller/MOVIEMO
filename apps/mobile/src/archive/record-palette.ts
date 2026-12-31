import { useAppearance } from "../appearance";

// 웹 기록 창(record-design.module.css)의 색을 그대로 옮긴 값이다.
const light = {
  surface: "#ffffff",
  ink: "#111111",
  onInk: "#ffffff",
  soft: "#ededf0",
  control: "#f2f2f5",
  line: "#e6e6ea",
  switchOff: "#d9d9df",
  starOff: "#dcdce2",
  strong: "#555555",
  gray: "#6d6d78",
  subtle: "#8a8a92",
  faint: "#9a9aa4",
  badge: "#f0f0f3",
  badgeText: "#63636e",
  done: "#fff0eb",
  doneText: "#b83113",
};

const dark: typeof light = {
  surface: "#202024",
  ink: "#f3f3f4",
  onInk: "#17171a",
  soft: "#2b2b31",
  control: "#28282d",
  line: "#3a3a41",
  switchOff: "#303037",
  starOff: "#55555f",
  strong: "#c8c8d0",
  gray: "#b5b5bf",
  subtle: "#b5b5bf",
  faint: "#9696a1",
  badge: "#28282d",
  badgeText: "#c8c8d0",
  done: "#432922",
  doneText: "#ff8a70",
};

export type RecordPalette = typeof light;

// createThemedStyles는 화면 색만 넘겨주므로 배경색으로 밝은 화면을 구분한다.
export function recordPalette(colors: { background: string }) {
  return colors.background === "#fafafa" ? light : dark;
}

export function useRecordPalette() {
  return recordPalette(useAppearance().colors);
}

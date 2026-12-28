import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Appearance, useColorScheme } from "react-native";
import { File, Paths } from "expo-file-system";
import { defaultAppearance, parseAppearanceMode, type AppearanceMode } from "@moviemo/domain/appearance";

const light = {
  background: "#fafafa",
  card: "#ffffff",
  subtle: "#ededf0",
  border: "#ddddda",
  text: "#161616",
  secondary: "#4a4a50",
  muted: "#65656c",
  accent: "#ff4b21",
  accentText: "#bd3512",
  notice: "#f0eee9",
  noticeText: "#4e493f",
  selected: "#ffffff",
  tint: "#ffebe4",
  error: "#ae3018",
  action: "#111111",
  onAction: "#ffffff",
};

type Palette = typeof light;

const dark: Palette = {
  background: "#141417",
  card: "#202024",
  subtle: "#2b2b31",
  border: "#3a3a41",
  text: "#f0f0f2",
  secondary: "#c8c8d0",
  muted: "#aaaab3",
  accent: "#ff7454",
  accentText: "#ff906f",
  notice: "#28282d",
  noticeText: "#c8c8d0",
  selected: "#41414a",
  tint: "#48281f",
  error: "#ff9585",
  action: "#f3f3f4",
  onAction: "#17171a",
};

type AppearanceValue = {
  mode: AppearanceMode;
  setMode: (mode: AppearanceMode) => void;
  isDark: boolean;
  colors: Palette;
};

const AppearanceContext = createContext<AppearanceValue | null>(null);

function preferenceFile() {
  return new File(Paths.document, "moviemo-appearance");
}

function readMode() {
  try {
    const file = preferenceFile();
    return parseAppearanceMode(file.exists ? file.textSync() : null);
  } catch {
    return defaultAppearance;
  }
}

function saveMode(mode: AppearanceMode) {
  try {
    preferenceFile().writeSync(mode);
  } catch {
    // 저장 공간이 부족해도 현재 실행 중인 앱에는 바로 적용한다.
  }
}

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [mode, setPreference] = useState(readMode);
  const system = useColorScheme();
  const isDark = mode === "system" ? system === "dark" : mode === "dark";
  // 모달의 상태 표시줄과 키보드 등 OS가 그리는 부분에도 앱에서 선택한 테마를 적용한다.
  useEffect(() => {
    Appearance.setColorScheme(mode === "system" ? "auto" : mode);
  }, [mode]);
  const value = useMemo<AppearanceValue>(() => ({
    mode, isDark, colors: isDark ? dark : light,
    setMode(nextMode) {
      setPreference(nextMode);
      saveMode(nextMode);
    },
  }), [mode, isDark]);
  return <AppearanceContext.Provider value={value}>{children}</AppearanceContext.Provider>;
}

export function useAppearance() {
  const value = useContext(AppearanceContext);
  if (!value) throw new Error("AppearanceProvider가 필요합니다.");
  return value;
}

// 각 화면은 두 테마의 스타일을 한 번만 만들고, 전환할 때 기존 화면 상태를 유지한다.
export function createThemedStyles<Styles>(create: (colors: Palette) => Styles) {
  const lightStyles = create(light);
  const darkStyles = create(dark);
  return function useThemedStyles() {
    return useAppearance().isDark ? darkStyles : lightStyles;
  };
}

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { useColorScheme } from "react-native";
import { File, Paths } from "expo-file-system";
import { defaultAppearance, parseAppearanceMode, type AppearanceMode } from "@moviemo/domain/appearance";

const light = {
  background: "#fafafa",
  card: "#ffffff",
  subtle: "#efefec",
  border: "#dedede",
  text: "#161616",
  secondary: "#414141",
  muted: "#656567",
  accent: "#bd3512",
  tint: "#ffebe4",
  error: "#ae3018",
  action: "#161616",
  onAction: "#ffffff",
};

type Palette = typeof light;

const dark: Palette = {
  background: "#131315",
  card: "#202024",
  subtle: "#303035",
  border: "#444448",
  text: "#faf9f7",
  secondary: "#dddcd9",
  muted: "#b6b5b3",
  accent: "#ff906f",
  tint: "#48281f",
  error: "#ff9585",
  action: "#484852",
  onAction: "#ffffff",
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

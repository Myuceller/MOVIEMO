import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { AppState, Pressable, StyleSheet, View } from "react-native";
import { Text } from "./typography";
import { File, Paths } from "expo-file-system";
import { readRegionPreference } from "./region-preference";
import { setClientLocale, setClientRegion, useI18n } from "@moviemo/i18n/client";
import { createThemedStyles } from "./appearance";
import { getAppLocale, readLanguagePreference, type LanguagePreference } from "./language-preference";

type LanguageSettings = {
  preference: LanguagePreference;
  selectLanguage: (preference: LanguagePreference) => void;
};

const LanguageContext = createContext<LanguageSettings | null>(null);

function preferenceFile() {
  return new File(Paths.document, "moviemo-language");
}

function applyLanguage(preference: LanguagePreference) {
  const deviceLocale = Intl.DateTimeFormat().resolvedOptions().locale;
  setClientLocale(getAppLocale(preference, deviceLocale));
}

const initialPreference = readLanguagePreference(() => {
  const file = preferenceFile();
  return file.exists ? file.textSync() : null;
});

// 첫 렌더와 첫 영화 요청부터 같은 언어를 사용한다.
applyLanguage(initialPreference);
setClientRegion(readRegionPreference());

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState(initialPreference);

  useEffect(() => {
    if (preference !== "system") return;
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") applyLanguage("system");
    });
    return () => subscription.remove();
  }, [preference]);

  function selectLanguage(nextPreference: LanguagePreference) {
    setPreference(nextPreference);
    applyLanguage(nextPreference);
    try {
      preferenceFile().writeSync(nextPreference);
    } catch {
      // 저장 공간이 부족해도 이번 실행 중에는 선택한 언어를 유지한다.
    }
  }

  return (
    <LanguageContext.Provider value={{ preference, selectLanguage }}>
      {children}
    </LanguageContext.Provider>
  );
}

const preferences = ["system", "ko", "en"] as const;

export function LanguagePicker() {
  const settings = useContext(LanguageContext);
  const styles = useStyles();
  const { t } = useI18n();
  if (!settings) throw new Error("LanguagePicker requires LanguageProvider.");
  const names = { system: t("시스템"), ko: "한국어", en: "English" };

  return (
    <View style={styles.choices} accessibilityRole="radiogroup" accessibilityLabel={t("언어")}>
      {preferences.map(option => {
        const selected = settings.preference === option;
        return (
          <Pressable
            key={option}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            style={[styles.choice, selected && styles.active]}
            onPress={() => settings.selectLanguage(option)}
          >
            <Text style={[styles.label, selected && styles.selected]}>{names[option]}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  choices: { flexDirection: "row", backgroundColor: colors.subtle, padding: 4, borderRadius: 26 },
  choice: { minHeight: 44, flex: 1, alignItems: "center", justifyContent: "center", borderRadius: 22 },
  label: { fontWeight: "600", color: colors.muted, textAlign: "center" },
  active: { backgroundColor: colors.selected, boxShadow: "0 2px 8px #0000001a" },
  selected: { color: colors.text, fontWeight: "700" },
}));

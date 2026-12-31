import { useMemo, useState } from "react";
import { FlatList, Modal, Pressable, StyleSheet, View } from "react-native";
import { Text, TextInput } from "./typography";
import { SafeAreaView } from "react-native-safe-area-context";
import { setClientRegion, useI18n } from "@moviemo/i18n/client";
import { getRegionName, getRegionOptions } from "@moviemo/i18n/region";
import { createThemedStyles, useAppearance } from "./appearance";
import { saveRegionPreference } from "./region-preference";
import { AlertHost } from "./app-alert";

export function RegionPicker({ detectedRegion }: { detectedRegion?: string }) {
  const { locale, region, t } = useI18n();
  const styles = useStyles();
  const { colors } = useAppearance();
  const [visible, setVisible] = useState(false);
  const [search, setSearch] = useState("");
  const countries = useMemo(() => getRegionOptions(locale), [locale]);
  const query = search.trim().toLowerCase();
  const automatic = detectedRegion && region === "auto"
    ? t("자동 · {country}", { country: getRegionName(detectedRegion, locale) })
    : t("현재 위치로 자동 설정");
  const selectedLabel = region === "auto" ? automatic : getRegionName(region, locale);
  const options = [
    { code: "auto", label: automatic },
    ...countries.filter(country =>
      country.label.toLowerCase().includes(query) || country.code.toLowerCase().includes(query)
    ),
  ];

  function closePicker() {
    setVisible(false);
    setSearch("");
  }

  function chooseRegion(code: string) {
    setClientRegion(code);
    saveRegionPreference(code);
    closePicker();
  }

  return (
    <>
      <Pressable accessibilityRole="button" style={styles.row} onPress={() => setVisible(true)}>
        <Text style={styles.label}>{t("시청 국가/지역")}</Text>
        <Text style={styles.value}>{selectedLabel} ›</Text>
      </Pressable>
      <Modal visible={visible} animationType="slide" onRequestClose={closePicker}>
        <SafeAreaView style={styles.page}>
          <View style={styles.row}>
            <Text accessibilityRole="header" style={styles.title}>{t("시청 국가/지역")}</Text>
            <Pressable accessibilityRole="button" onPress={closePicker} hitSlop={10}>
              <Text style={styles.label}>{t("닫기")}</Text>
            </Pressable>
          </View>
          <Text style={styles.help}>{t("선택한 국가의 시청처와 극장 개봉일을 표시해요. 자동 설정은 접속한 네트워크를 기준으로 해요.")}</Text>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={t("국가 이름 또는 코드 검색")}
            accessibilityLabel={t("국가 이름 또는 코드 검색")}
            placeholderTextColor={colors.muted}
            style={styles.search}
          />
          <FlatList
            data={options}
            keyboardShouldPersistTaps="handled"
            keyExtractor={item => item.code}
            renderItem={({ item }) => (
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: item.code === region }}
                style={styles.row}
                onPress={() => chooseRegion(item.code)}
              >
                <Text style={styles.label}>{item.label}</Text>
                {item.code === region && <Text style={styles.check}>✓</Text>}
              </Pressable>
            )}
          />
        </SafeAreaView>
        <AlertHost />
      </Modal>
    </>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background, paddingHorizontal: 20 },
  row: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    gap: 12, minHeight: 48, paddingVertical: 8,
  },
  title: { fontSize: 20, fontWeight: "700", color: colors.text },
  label: { fontSize: 15, fontWeight: "600", color: colors.text, flexShrink: 1 },
  value: { fontSize: 14, textAlign: "right", color: colors.muted, flexShrink: 1 },
  help: { fontSize: 14, lineHeight: 20, color: colors.muted },
  search: { backgroundColor: colors.subtle, color: colors.text, padding: 14, borderRadius: 12, marginVertical: 14 },
  check: { color: colors.accent, fontWeight: "700", fontSize: 18 },
}));

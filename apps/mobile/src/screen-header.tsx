import { useI18n } from "@moviemo/i18n/client";
import type { NativeStackHeaderProps } from "@react-navigation/native-stack";
import { StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { createThemedStyles, useAppearance } from "./appearance";
import { FeedbackButton } from "./press-feedback";
import { Text } from "./typography";

// 뒤로 가기와 화면 이름을 붙여 둔 상단 줄. 기본 헤더는 둘 사이 간격을 줄일 수 없다.
export function ScreenHeader({ options, route, navigation, back }: NativeStackHeaderProps) {
  const { t } = useI18n();
  const styles = useStyles();
  const { colors } = useAppearance();
  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.safe}>
      <View style={styles.bar}>
        {back && (
          <FeedbackButton accessibilityRole="button" accessibilityLabel={t("뒤로 가기")} onPress={navigation.goBack}
            style={styles.back}>
            <Ionicons name="chevron-back" size={26} color={colors.text} />
          </FeedbackButton>
        )}
        <Text accessibilityRole="header" numberOfLines={1} style={[styles.title, !back && styles.titleAlone]}>
          {options.title ?? route.name}
        </Text>
        {options.headerRight?.({ canGoBack: Boolean(back), tintColor: colors.text })}
      </View>
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  safe: { backgroundColor: colors.background },
  bar: { minHeight: 56, flexDirection: "row", alignItems: "center", paddingLeft: 6, paddingRight: 14 },
  back: { width: 40, height: 44, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, marginLeft: 2, color: colors.text, fontSize: 20, fontWeight: "700", letterSpacing: -0.4 },
  titleAlone: { marginLeft: 12 },
}));

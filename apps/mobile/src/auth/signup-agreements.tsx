import { createThemedStyles, useAppearance } from "../appearance";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { signupPolicy, type SignupConsent } from "@moviemo/domain/signup-policy";
import { PolicyReader } from "../settings/policy-reader";

export function emptySignupConsent(): SignupConsent {
  return {
    termsVersion: signupPolicy.termsVersion,
    privacyVersion: signupPolicy.privacyVersion,
    ageConfirmed: false,
    termsAccepted: false,
    privacyAcknowledged: false,
  };
}

const items = [
  { key: "ageConfirmed", label: "만 14세 이상입니다", document: null },
  { key: "termsAccepted", label: "이용약관에 동의합니다", document: "terms" },
  { key: "privacyAcknowledged", label: "개인정보 처리방침을 확인했습니다", document: "privacy" },
] as const;

interface AgreementProps {
  value: SignupConsent;
  onChange: (consent: SignupConsent) => void;
  disabled: boolean;
}

export function SignupAgreements({ value, onChange, disabled }: AgreementProps) {
  const styles = useStyles();
  const { colors } = useAppearance();
  const [reading, setReading] = useState<"terms" | "privacy" | null>(null);
  return (
    <View style={styles.card}>
      <Text style={styles.title}>가입 전 필수 확인</Text>
      {items.map(({ key, label, document }) => (
        <View key={key} style={styles.row}>
          <Pressable style={styles.choice} accessibilityRole="checkbox" accessibilityLabel={label}
            accessibilityState={{ checked: value[key], disabled }} disabled={disabled}
            onPress={() => onChange({ ...value, [key]: !value[key] })}>
            <Ionicons name={value[key] ? "checkmark-circle" : "ellipse-outline"} size={23}
              color={value[key] ? colors.accent : colors.muted} />
            <Text style={styles.label}>{label}</Text>
          </Pressable>
          {document && (
            <Pressable accessibilityRole="button" disabled={disabled} style={styles.read}
              accessibilityLabel={document === "terms" ? "이용약관 전문 보기" : "개인정보 처리방침 전문 보기"}
              onPress={() => setReading(document)}>
              <Text style={styles.link}>보기</Text>
            </Pressable>
          )}
        </View>
      ))}
      {reading && <PolicyReader document={reading} onClose={() => setReading(null)} />}
    </View>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  card: { padding: 15, borderRadius: 16, backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1 },
  title: { fontSize: 16, fontWeight: "800", color: colors.text, marginBottom: 6 },
  row: { flexDirection: "row", alignItems: "center" },
  choice: { flex: 1, flexDirection: "row", gap: 8, alignItems: "center", minHeight: 44 },
  label: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.text },
  read: { minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center" },
  link: { color: colors.accent, fontSize: 14, fontWeight: "700" },
}));

import { useI18n } from "@moviemo/i18n/client";
import { createThemedStyles, useAppearance } from "../appearance";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { accent } from "./components";

export function Rating({ label, value, onChange, onSelectEnd, highlighted }: {
  label: string;
  value: number | null;
  onChange: (rating: number) => void;
  onSelectEnd?: () => void;
  highlighted?: boolean;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const { colors } = useAppearance();
  const [width, setWidth] = useState(0);
  const rating = value ?? 0;
  const textColor = highlighted ? "#171616" : colors.text;
  const emptyStarColor = highlighted ? "#9b8c77" : colors.border;
  const stepStyle = [styles.step, highlighted && styles.highlightedStep];

  function step(delta: number) {
    onChange(Math.max(0, Math.min(5, Math.round((rating + delta) * 10) / 10)));
    onSelectEnd?.();
  }

  function select(position: number) {
    if (width <= 0) return;
    onChange(Math.max(0, Math.min(5, Math.round(50 * position / width) / 10)));
  }

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityLabel={t("{label} 0.1점 낮추기", { label })} accessibilityRole="button"
        style={stepStyle} onPress={() => step(-0.1)}
      >
        <Ionicons name="remove" size={19} color={textColor} />
      </Pressable>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ min: 0, max: 5, now: rating, text: value === null ? t("미평가") : rating.toFixed(1) }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={event => step(event.nativeEvent.actionName === "increment" ? 0.1 : -0.1)}
        style={styles.stars}
        onLayout={event => setWidth(event.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onResponderGrant={event => select(event.nativeEvent.locationX)}
        onResponderMove={event => select(event.nativeEvent.locationX)}
        onResponderRelease={onSelectEnd}
        onResponderTerminationRequest={() => false}
      >
        {/* 레이아웃 전 0 크기 아이콘은 Android에서 글꼴 측정 오류가 난다. */}
        {width > 0 && [0, 1, 2, 3, 4].map(index => {
          const fill = Math.max(0, Math.min(1, rating - index));
          const size = Math.max(1, Math.min(32, width / 5));
          return (
            <View pointerEvents="none" key={index} style={styles.star}>
              <View>
                <Ionicons name="star" size={size} color={emptyStarColor} />
                <View style={[styles.fill, { width: size * fill }]}>
                  <Ionicons name="star" size={size} color={accent} style={{ width: size }} />
                </View>
              </View>
            </View>
          );
        })}
      </View>
      <Pressable
        accessibilityLabel={t("{label} 0.1점 높이기", { label })} accessibilityRole="button"
        style={stepStyle} onPress={() => step(0.1)}
      >
        <Ionicons name="add" size={19} color={textColor} />
      </Pressable>
      <Text style={[styles.value, { color: textColor }]}>{value === null ? "―" : value.toFixed(1)}</Text>
    </View>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 5 },
  step: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.subtle, alignItems: "center", justifyContent: "center" },
  highlightedStep: { backgroundColor: "#ece5d9" },
  stars: { flex: 1, height: 48, flexDirection: "row", alignItems: "center" },
  star: { flex: 1, alignItems: "center" },
  fill: { position: "absolute", left: 0, top: 0, overflow: "hidden" },
  value: { textAlign: "right", fontSize: 19, fontWeight: "800", minWidth: 37, fontVariant: ["tabular-nums"] },
}));

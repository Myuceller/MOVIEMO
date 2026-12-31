import { useEffect } from "react";
import { Animated, Pressable, StyleSheet, useAnimatedValue } from "react-native";
import { useRecordPalette } from "./record-palette";

// 웹 기록 창의 42×26 스위치와 같은 크기와 색을 쓴다.
export function RecordSwitch({ label, value, onColor, onChange }: {
  label: string;
  value: boolean;
  onColor: string;
  onChange: (value: boolean) => void;
}) {
  const palette = useRecordPalette();
  const offset = useAnimatedValue(value ? 16 : 0);
  useEffect(() => {
    Animated.timing(offset, { toValue: value ? 16 : 0, duration: 200, useNativeDriver: true }).start();
  }, [offset, value]);
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value }}
      hitSlop={9} onPress={() => onChange(!value)}
      style={[styles.track, { backgroundColor: value ? onColor : palette.switchOff }]}>
      <Animated.View style={[styles.knob, {
        backgroundColor: value ? palette.onInk : "#ffffff",
        transform: [{ translateX: offset }],
      }]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: { width: 42, height: 26, borderRadius: 13, padding: 3 },
  knob: { width: 20, height: 20, borderRadius: 10, elevation: 2 },
});

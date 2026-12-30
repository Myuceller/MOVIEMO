import { useI18n } from "@moviemo/i18n/client";
import { createThemedStyles, useAppearance } from "../appearance";
import { useRef, useState, type ComponentRef } from "react";
import { Pressable, StyleSheet, View, type GestureResponderEvent } from "react-native";
import { Text, TextInput } from "../typography";
import Ionicons from "@expo/vector-icons/Ionicons";
import { accent } from "./components";
import { startRatingGesture } from "./rating-gesture";
import { parseRatingInput, ratingCaption, roundRating } from "./rating-value";

export function Rating({ label, value, onChange, onSelectEnd, highlighted, inline, disabled, onAdjustingChange }: {
  label: string;
  value: number | null;
  onChange: (rating: number) => void;
  onSelectEnd?: () => void;
  highlighted?: boolean;
  inline?: boolean;
  disabled?: boolean;
  onAdjustingChange?: (isAdjusting: boolean) => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const { colors } = useAppearance();
  const [width, setWidth] = useState(0);
  const textColor = highlighted ? "#171616" : colors.text;
  const emptyStarColor = highlighted ? "#9b8c77" : colors.border;
  const stepStyle = [styles.step, highlighted && styles.highlightedStep];
  const gesture = useRef<ReturnType<typeof startRatingGesture> | null>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const [numberDraft, setNumberDraft] = useState<string | null>(null);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const displayed = preview ?? value;
  const rating = displayed ?? 0;

  function setRating(next: number) {
    if (disabled) return;
    input.current?.blur();
    setNumberDraft(null);
    onChange(roundRating(next));
    onSelectEnd?.();
  }

  function step(delta: number) {
    setRating(rating + delta);
  }

  function typeRating(text: string) {
    const parsed = parseRatingInput(text);
    if (parsed === null && !["", ".", ","].includes(text)) return;
    setNumberDraft(parsed === 5 ? "5" : text);
    if (parsed !== null) onChange(parsed);
  }

  function cancelGesture() {
    gesture.current?.cancel();
    gesture.current = null;
    setPreview(null);
    onAdjustingChange?.(false);
  }

  function move({ nativeEvent }: GestureResponderEvent) {
    if (nativeEvent.touches.length !== 1) return cancelGesture();
    setPreview(gesture.current?.preview(nativeEvent) ?? null);
  }

  function release({ nativeEvent }: GestureResponderEvent) {
    const nextRating = gesture.current?.finish(nativeEvent);
    cancelGesture();
    if (nextRating != null) setRating(nextRating);
  }

  const control = (
    <View style={styles.row}>
      <Pressable
        accessibilityLabel={t("{label} 0.1점 낮추기", { label })} accessibilityRole="button"
        style={stepStyle} disabled={disabled} onPress={() => step(-0.1)}
      >
        <Ionicons name="remove" size={19} color={textColor} />
      </Pressable>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityState={{ disabled }}
        accessibilityLabel={label}
        accessibilityValue={{ min: 0, max: 5, now: rating, text: displayed === null ? t("미평가") : rating.toFixed(1) }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={event => step(event.nativeEvent.actionName === "increment" ? 0.1 : -0.1)}
        style={styles.stars}
        onLayout={event => setWidth(event.nativeEvent.layout.width)}
        onStartShouldSetResponder={event => !disabled && width > 0 && event.nativeEvent.touches.length === 1}
        onResponderGrant={event => {
          gesture.current = startRatingGesture(event.nativeEvent, width);
          onAdjustingChange?.(true);
        }}
        onResponderMove={move}
        onResponderRelease={release}
        onResponderTerminationRequest={() => gesture.current?.canYieldToScroll() ?? true}
        onResponderTerminate={cancelGesture}
        onTouchStart={event => { if (event.nativeEvent.touches.length > 1) cancelGesture(); }}
        onTouchCancel={cancelGesture}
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
        style={stepStyle} disabled={disabled} onPress={() => step(0.1)}
      >
        <Ionicons name="add" size={19} color={textColor} />
      </Pressable>
      {highlighted ? (
        <Text style={styles.highlightedValue}>{displayed === null ? "―" : rating.toFixed(1)}</Text>
      ) : (
          <TextInput
            ref={input}
            accessibilityLabel={t("{label} 숫자 입력", { label })}
            accessibilityHint={t("0점부터 5점까지 소수 첫째 자리로 입력하세요.")}
            keyboardType="decimal-pad"
            selectTextOnFocus
            editable={!disabled}
            maxLength={3}
            maxFontSizeMultiplier={1.25}
            style={styles.value}
            placeholder="―"
            placeholderTextColor={colors.muted}
            value={preview?.toFixed(1) ?? numberDraft ?? value?.toFixed(1) ?? ""}
            onChangeText={typeRating}
            onBlur={() => setNumberDraft(null)}
          />
      )}
    </View>
  );

  if (inline || highlighted) return control;
  return (
    <View>
      {control}
      <View style={styles.row}>
        <Text style={styles.caption}>{disabled ? t("별점은 천천히 남겨도 좋아요") : ratingCaption(displayed, t)}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t("0점 주기")} disabled={disabled}
          onPress={() => setRating(0)} style={styles.zero}>
          <Text style={styles.zeroLabel}>{t("0점")}</Text>
        </Pressable>
      </View>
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
  highlightedValue: { color: "#171616", textAlign: "right", fontSize: 19, fontWeight: "800", minWidth: 38 },
  value: { textAlign: "center", color: colors.text, fontSize: 18, fontWeight: "800", width: 54, minHeight: 42,
    backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 12,
    padding: 0, fontVariant: ["tabular-nums"] },
  caption: { flex: 1, color: colors.muted, fontSize: 13 },
  zero: { minWidth: 48, minHeight: 38, alignItems: "center", justifyContent: "center" },
  zeroLabel: { color: colors.accentText, fontSize: 14, fontWeight: "600" },
}));

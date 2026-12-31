import { useI18n } from "@moviemo/i18n/client";
import { createThemedStyles, useAppearance } from "../appearance";
import { useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Image, Pressable, StyleSheet, View, type GestureResponderEvent } from "react-native";
import { Text, TextInput } from "../typography";
import { recordPalette, useRecordPalette } from "./record-palette";
import { startRatingGesture } from "./rating-gesture";
import { parseRatingInput, ratingCaption, roundRating } from "./rating-value";

/* eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro 번들에 포함할 별 그림 */
const starShape = require("../../assets/icons/rating-star.png");

export function Rating({ label, value, onChange, inline, disabled, status, onAdjustingChange }: {
  label: string;
  value: number | null;
  onChange: (rating: number) => void;
  inline?: boolean;
  disabled?: boolean;
  /** 큰 별점 오른쪽에 붙는 관람·평가 상태 */
  status?: ReactNode;
  onAdjustingChange?: (isAdjusting: boolean) => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const { colors } = useAppearance();
  const [width, setWidth] = useState(0);
  const gesture = useRef<ReturnType<typeof startRatingGesture> | null>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const [numberDraft, setNumberDraft] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const palette = useRecordPalette();
  const displayed = disabled ? null : preview ?? value;
  const rating = displayed ?? 0;

  function setRating(next: number) {
    if (disabled) return;
    input.current?.blur();
    setNumberDraft(null);
    onChange(roundRating(next));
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

  const stars = (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityState={{ disabled }}
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 5, now: rating, text: displayed === null ? t("평가 전") : rating.toFixed(1) }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={event => step(event.nativeEvent.actionName === "increment" ? 0.1 : -0.1)}
      style={[inline ? styles.inlineStars : styles.stars, disabled && styles.faded]}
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
        const size = Math.max(1, width / 5);
        return (
          <View pointerEvents="none" key={index} style={[styles.star, { height: size }]}>
            <View>
              <Image source={starShape} style={{ width: size, height: size, tintColor: palette.starOff }} />
              <View style={[styles.fill, { width: size * fill }]}>
                <Image source={starShape} style={{ width: size, height: size, tintColor: colors.accent }} />
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );

  const shownNumber = preview?.toFixed(1) ?? numberDraft ?? (displayed ?? 0).toFixed(1);
  const numberInput = (
    <TextInput
      ref={input}
      accessibilityLabel={t("{label} 숫자 입력", { label })}
      accessibilityHint={t("0점부터 5점까지 소수 첫째 자리로 입력하세요.")}
      keyboardType="decimal-pad"
      selectTextOnFocus
      editable={!disabled}
      maxLength={3}
      maxFontSizeMultiplier={1.1}
      style={[inline ? styles.value : styles.numberInput, disabled && { color: palette.faint },
        !inline && !typing && styles.hidden]}
      value={shownNumber}
      onChangeText={typeRating}
      onFocus={() => setTyping(true)}
      onBlur={() => {
        setTyping(false);
        setNumberDraft(null);
      }}
    />
  );

  if (inline) {
    return (
      <View style={styles.inline}>
        {stars}
        {numberInput}
      </View>
    );
  }
  return (
    <View style={styles.control}>
      <View style={styles.readout}>
        <View style={styles.score}>
          {/* 글자끼리는 밑선이 맞는다. 입력 칸은 숫자 위에 겹쳐 두고 입력할 때만 보인다. */}
          <View>
            <Text maxFontSizeMultiplier={1.1} style={[styles.number, disabled && { color: palette.faint },
              typing && styles.hidden]}>{shownNumber}</Text>
            {numberInput}
          </View>
          <Text maxFontSizeMultiplier={1.1} style={styles.total}>/ 5</Text>
        </View>
        <View style={styles.aside}>
          {status}
          {(disabled || displayed !== null) && (
            <Text style={styles.caption}>{disabled ? t("별점은 천천히 남겨도 좋아요") : ratingCaption(displayed, t)}</Text>
          )}
        </View>
      </View>
      {stars}
      <Pressable accessibilityRole="button" accessibilityLabel={t("0점 주기")} disabled={disabled}
        onPress={() => setRating(0)} style={[styles.zero, disabled && styles.faded]}>
        <Text style={styles.zeroLabel}>{t("0점")}</Text>
      </Pressable>
    </View>
  );
}

const useStyles = createThemedStyles(colors => {
  const palette = recordPalette(colors);
  return StyleSheet.create({
    control: { paddingTop: 14, borderTopWidth: 2, borderColor: palette.ink },
    readout: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 14 },
    score: { flexDirection: "row", alignItems: "baseline", gap: 8 },
    number: { minWidth: 104, includeFontPadding: false, color: palette.ink, fontSize: 68, lineHeight: 80,
      fontWeight: "800", letterSpacing: -3, fontVariant: ["tabular-nums"] },
    numberInput: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, padding: 0, includeFontPadding: false,
      color: palette.ink, fontSize: 68, fontWeight: "800", letterSpacing: -3, fontVariant: ["tabular-nums"] },
    hidden: { opacity: 0 },
    total: { includeFontPadding: false, fontSize: 24, fontWeight: "600", color: palette.faint },
    aside: { flex: 1, alignItems: "flex-end", gap: 8 },
    caption: { textAlign: "right", fontSize: 15, fontWeight: "600", color: palette.strong },
    stars: { flexDirection: "row", alignItems: "center", marginHorizontal: -4, minHeight: 48 },
    inline: { flex: 1, flexDirection: "row", alignItems: "center", gap: 6 },
    inlineStars: { width: 120, flexShrink: 1, flexDirection: "row", alignItems: "center", minHeight: 44 },
    star: { flex: 1, alignItems: "center", justifyContent: "center" },
    fill: { position: "absolute", left: 0, top: 0, overflow: "hidden" },
    value: { marginLeft: "auto", minWidth: 54, height: 44, padding: 0, paddingHorizontal: 4, textAlign: "right",
      color: palette.ink, fontSize: 20, fontWeight: "800", letterSpacing: -0.6, fontVariant: ["tabular-nums"] },
    faded: { opacity: 0.4 },
    zero: { alignSelf: "flex-end", minHeight: 44, justifyContent: "center", paddingLeft: 14, paddingRight: 4, marginTop: 4 },
    zeroLabel: { fontSize: 16, fontWeight: "600", textDecorationLine: "underline",
      color: palette.subtle },
  });
});

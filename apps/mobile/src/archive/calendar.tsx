import { formatMonth } from "../language-preference";
import { useI18n } from "@moviemo/i18n/client";
import { createThemedStyles, useAppearance } from "../appearance";
import { type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "../typography";
import { FeedbackButton } from "../press-feedback";
import Ionicons from "@expo/vector-icons/Ionicons";
import { calendarWeeks, seoulDate, shiftMonth } from "./model";
import { accent, useUiStyles } from "./components";

export const weekdaysByLocale = {
  ko: ["일", "월", "화", "수", "목", "금", "토"],
  en: ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"],
};

function CalendarRows({ month, layout, children }: {
  month: string;
  layout: "picker" | "diary";
  children: (day: string) => ReactNode;
}) {
  const styles = useGridStyles();
  const isDiary = layout === "diary";
  // 포스터가 없는 주도 높이가 있어야 절대 위치로 놓인 날짜가 안드로이드에서 사라지지 않는다.
  return calendarWeeks(month).map((week, index) => (
    <View key={index} style={[styles.row, isDiary ? styles.diary : styles.picker]}>
      {week.map((day, column) => (
        <View key={day || column} style={[
          styles.column, isDiary && styles.cell, isDiary && !day && styles.empty,
        ]}>
          {day ? children(day) : null}
        </View>
      ))}
    </View>
  ));
}

const useGridStyles = createThemedStyles(colors => StyleSheet.create({
  row: { width: "100%", flexDirection: "row" },
  picker: { aspectRatio: 7, minHeight: 40 },
  diary: { aspectRatio: 7 * 0.7, minHeight: 56 },
  column: { flex: 1 },
  cell: {
    backgroundColor: colors.card, overflow: "hidden",
    borderRightWidth: 1, borderBottomWidth: 1, borderColor: colors.border,
  },
  empty: { backgroundColor: colors.subtle },
}));

export function Calendar({
  month, onMonth, selected, onDay, today = seoulDate(), minDate = "0001-01-01", maxDate = today,
}: {
  month: string;
  onMonth: (month: string) => void;
  selected?: string;
  onDay: (date: string) => void;
  today?: string;
  minDate?: string;
  maxDate?: string;
}) {
  const { t, locale } = useI18n();
  const weekdays = weekdaysByLocale[locale];
  const styles = useStyles();
  const uiStyles = useUiStyles();
  const { colors } = useAppearance();
  const firstMonth = month <= minDate.slice(0, 7);
  const latestMonth = month >= maxDate.slice(0, 7);
  const currentMonth = (today < minDate ? minDate : today).slice(0, 7);
  return (
    <View>
      <View style={uiStyles.between}>
        <FeedbackButton
          accessibilityRole="button" accessibilityLabel={t("이전 달")} style={styles.monthControl}
          disabled={firstMonth} onPress={() => onMonth(shiftMonth(month, -1))}
        >
          <Ionicons name="chevron-back" size={22} color={firstMonth ? colors.border : colors.text} />
        </FeedbackButton>
        <FeedbackButton accessibilityLabel={t("이번 달로 돌아가기")} accessibilityRole="button" onPress={() => onMonth(currentMonth)}>
          <Text style={uiStyles.heading}>{formatMonth(month, locale, true)}</Text>
        </FeedbackButton>
        <FeedbackButton
          accessibilityRole="button" accessibilityLabel={t("다음 달")} style={styles.monthControl}
          disabled={latestMonth} onPress={() => onMonth(shiftMonth(month, 1))}
        >
          <Ionicons name="chevron-forward" size={22} color={latestMonth ? colors.border : colors.text} />
        </FeedbackButton>
      </View>
      <View style={styles.weekdays}>
        {weekdays.map(day => <Text key={day} style={styles.weekday}>{day}</Text>)}
      </View>
      <CalendarRows month={month} layout="picker">
        {day => {
          const disabled = day < minDate || day > maxDate;
          return (
            <FeedbackButton
              accessibilityRole="button"
              accessibilityLabel={day}
              accessibilityState={{ selected: day === selected, disabled }}
              disabled={disabled}
              onPress={() => onDay(day)}
              style={styles.day}
            >
              <View style={[styles.tile, day === today && styles.today, selected === day && styles.selected]}>
                <Text style={[
                  styles.number, day === today && styles.bold, disabled && styles.disabled,
                  day === selected && styles.highlight,
                ]}>
                  {Number(day.slice(-2))}
                </Text>
              </View>
            </FeedbackButton>
          );
        }}
      </CalendarRows>
    </View>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  monthControl: { padding: 10 },
  weekdays: { flexDirection: "row", marginTop: 12, marginBottom: 8 },
  weekday: { flex: 1, textAlign: "center", fontSize: 12, color: colors.muted },
  day: { flex: 1, padding: 1.5 },
  tile: {
    flex: 1, borderRadius: 8, backgroundColor: colors.subtle, alignItems: "center",
    justifyContent: "center", borderColor: "transparent", borderWidth: 1.5, overflow: "hidden",
  },
  number: { fontSize: 13, fontWeight: "500", color: colors.secondary, fontVariant: ["tabular-nums"] },
  today: { borderColor: "#ff9678" },
  bold: { color: colors.accent, fontWeight: "800" },
  selected: { borderColor: accent, backgroundColor: accent },
  highlight: { color: "white", fontWeight: "800", backgroundColor: accent },
  disabled: { color: colors.border },
}));

export function DiaryCalendar({ month, onMonth, onDay, countForDay, posterForDay, disabled }: {
  month: string;
  onMonth: (month: string) => void;
  onDay: (day: string) => void;
  countForDay: (day: string) => number;
  posterForDay: (day: string) => ReactNode;
  disabled: boolean;
}) {
  const { t } = useI18n();
  const styles = useDiaryStyles();
  const { colors } = useAppearance();
  const today = seoulDate();
  const firstMonth = month === "0001-01";
  const lastMonth = month === "9999-12";
  return (
    <View>
      <View style={styles.header}>
        <View style={styles.monthLabel}>
          <Text style={styles.month} maxFontSizeMultiplier={1.15}>{month.slice(5)}</Text>
          <Text style={styles.year} numberOfLines={2} adjustsFontSizeToFit>
            {month.slice(0, 4)}{"\n"}MY FILM DIARY
          </Text>
        </View>
        <View style={styles.controls}>
          <FeedbackButton accessibilityRole="button" accessibilityLabel={t("이전 달")} style={styles.arrow}
            disabled={firstMonth} onPress={() => onMonth(shiftMonth(month, -1))}>
            <Ionicons name="chevron-back" size={20} color={firstMonth ? colors.border : colors.text} />
          </FeedbackButton>
          <FeedbackButton accessibilityRole="button"
            style={styles.reset} onPress={() => onMonth(today.slice(0, 7))}>
            <Text style={styles.resetText} maxFontSizeMultiplier={1.2}>{t("이번 달")}</Text>
          </FeedbackButton>
          <FeedbackButton accessibilityRole="button" accessibilityLabel={t("다음 달")} style={styles.arrow}
            disabled={lastMonth} onPress={() => onMonth(shiftMonth(month, 1))}>
            <Ionicons name="chevron-forward" size={20} color={lastMonth ? colors.border : colors.text} />
          </FeedbackButton>
        </View>
      </View>
      <View style={styles.weekdays}>
        {weekdaysByLocale.en.map((day, index) => (
          <Text key={day} style={[styles.weekday, index === 0 && styles.sunday]} maxFontSizeMultiplier={1.1}>
            {day}
          </Text>
        ))}
      </View>
      <View style={styles.grid}>
        <CalendarRows month={month} layout="diary">
          {day => {
            const count = countForDay(day);
            const poster = posterForDay(day);
            return (
              <FeedbackButton accessibilityRole="button" disabled={disabled}
                accessibilityLabel={t("{day}, {count}편 기록", { day, count })}
                style={({ pressed }) => [styles.cell, pressed && styles.pressed]}
                onPress={() => onDay(day)}>
                {poster}
                <Text maxFontSizeMultiplier={1.15} style={[
                  styles.number, !!poster && styles.posterNumber, day === today && styles.today,
                ]}>
                  {Number(day.slice(-2))}
                </Text>
                {count > 1 && <Text style={styles.badge} maxFontSizeMultiplier={1.1}>+{count - 1}</Text>}
              </FeedbackButton>
            );
          }}
        </CalendarRows>
      </View>
    </View>
  );
}

const useDiaryStyles = createThemedStyles(colors => StyleSheet.create({
  header: {
    borderTopWidth: 1, borderTopColor: colors.border, flexDirection: "row", alignItems: "center",
    paddingTop: 24, paddingBottom: 18, gap: 6,
  },
  monthLabel: { flex: 1, flexDirection: "row", alignItems: "center", gap: 9 },
  month: { fontSize: 45, lineHeight: 48, fontWeight: "600", color: colors.text, letterSpacing: -3 },
  year: { fontSize: 12, fontWeight: "500", color: colors.muted, flexShrink: 1, lineHeight: 16 },
  controls: { flexDirection: "row", gap: 2 },
  arrow: {
    width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center",
    backgroundColor: colors.subtle,
  },
  reset: {
    height: 44, borderRadius: 22, backgroundColor: colors.subtle, paddingHorizontal: 9, justifyContent: "center",
  },
  resetText: { fontSize: 12, fontWeight: "600", color: colors.text },
  weekdays: { flexDirection: "row", marginBottom: 5 },
  weekday: { flex: 1, color: colors.muted, textAlign: "center", paddingVertical: 7, fontSize: 13, fontWeight: "600", letterSpacing: 0.4 },
  sunday: { color: colors.accentText },
  grid: { borderTopWidth: 1, borderLeftWidth: 1, borderColor: colors.border },
  cell: { flex: 1 },
  pressed: { opacity: 0.65 },
  number: {
    position: "absolute", top: 3, left: 3, width: 18, lineHeight: 18, borderRadius: 5, overflow: "hidden",
    color: colors.text, textAlign: "center", fontSize: 12, fontWeight: "600", fontVariant: ["tabular-nums"],
  },
  posterNumber: { color: "#fff", backgroundColor: "#0006" },
  today: { backgroundColor: "#c43b1d", color: "#fff" },
  badge: {
    position: "absolute", top: 23, left: 3, paddingHorizontal: 3, borderRadius: 4, overflow: "hidden",
    fontSize: 10, lineHeight: 14, backgroundColor: "#0009", color: "#fff",
  },
}));

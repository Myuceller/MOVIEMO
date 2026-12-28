import { createThemedStyles, useAppearance } from "../appearance";
import { type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { calendarCells, seoulDate, shiftMonth } from "./model";
import { accent, useUiStyles } from "./components";

const weekdays = ["일", "월", "화", "수", "목", "금", "토"];

export function Calendar({ month, onMonth, selected, onDay, posterForDay }: {
  month: string;
  onMonth: (month: string) => void;
  selected?: string;
  onDay: (date: string) => void;
  posterForDay?: (date: string) => ReactNode;
}) {
  const styles = useStyles();
  const uiStyles = useUiStyles();
  const { colors } = useAppearance();
  const today = seoulDate();
  const firstMonth = month === "0001-01";
  const latestMonth = month >= today.slice(0, 7);
  return (
    <View style={styles.board}>
      <View style={uiStyles.between}>
        <Pressable
          accessibilityRole="button" accessibilityLabel="이전 달" style={styles.monthControl}
          disabled={firstMonth} onPress={() => onMonth(shiftMonth(month, -1))}
        >
          <Ionicons name="chevron-back" size={22} color={firstMonth ? colors.border : colors.text} />
        </Pressable>
        <Pressable accessibilityLabel="이번 달로 돌아가기" accessibilityRole="button" onPress={() => onMonth(today.slice(0, 7))}>
          <Text style={uiStyles.heading}>{month.slice(0, 4)}년 {Number(month.slice(5))}월</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button" accessibilityLabel="다음 달" style={styles.monthControl}
          disabled={latestMonth} onPress={() => onMonth(shiftMonth(month, 1))}
        >
          <Ionicons name="chevron-forward" size={22} color={latestMonth ? colors.border : colors.text} />
        </Pressable>
      </View>
      <View style={styles.grid}>
        {weekdays.map(day => <Text key={day} style={[styles.column, styles.weekday]}>{day}</Text>)}
        {calendarCells(month).map((day, index) => {
          if (!day) return <View key={"gap-" + index} style={styles.column} />;
          const poster = posterForDay?.(day);
          return (
            <Pressable
              key={day}
              accessibilityRole="button"
              accessibilityLabel={day + (poster ? " 관람 기록 있음" : "")}
              accessibilityState={{ selected: day === selected, disabled: day > today }}
              disabled={day > today}
              onPress={() => onDay(day)}
              style={[styles.column, styles.day, posterForDay && styles.tall]}
            >
              <View style={[styles.tile, day === today && styles.today, selected === day && styles.selected]}>
                {poster}
                <Text style={[
                  styles.number, day === today && styles.bold, day > today && styles.disabled,
                  !!poster && styles.overlay, day === selected && styles.highlight,
                ]}>
                  {Number(day.slice(-2))}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  board: { gap: 12 },
  monthControl: { padding: 10 },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  column: { width: "14.2857%" },
  weekday: { textAlign: "center", fontSize: 12, color: colors.muted, paddingBottom: 8 },
  day: { aspectRatio: 1, padding: 1.5 },
  tall: { aspectRatio: 2 / 3 },
  tile: {
    flex: 1, borderRadius: 8, backgroundColor: colors.subtle, alignItems: "center",
    justifyContent: "center", borderColor: "transparent", borderWidth: 1.5, overflow: "hidden",
  },
  number: { fontSize: 13, fontWeight: "500", color: colors.secondary, fontVariant: ["tabular-nums"] },
  overlay: {
    position: "absolute", bottom: 2, right: 2, backgroundColor: "#161616b5", color: "white", fontSize: 11,
    paddingHorizontal: 4, paddingVertical: 1, borderRadius: 5, overflow: "hidden",
  },
  today: { borderColor: "#ff9678" },
  bold: { color: colors.accent, fontWeight: "800" },
  selected: { borderColor: accent, backgroundColor: accent },
  highlight: { color: "white", fontWeight: "800", backgroundColor: accent },
  disabled: { color: colors.border },
}));

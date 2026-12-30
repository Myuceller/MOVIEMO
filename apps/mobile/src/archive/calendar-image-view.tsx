import { useI18n } from "@moviemo/i18n/client";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "../typography";
import type { ArchiveMovie } from "@moviemo/types";
import type { CalendarSummary } from "./calendar-image";
import { weekdaysByLocale } from "./calendar";
import { accent } from "./components";

interface CalendarImageProps {
  month: CalendarSummary;
  story: boolean;
  width: number;
  ink: string;
  line: string;
  poster: (movie: ArchiveMovie, width: number, height: number, slot: string) => ReactNode;
}

function StoryBest({ month, width, ink, poster }: CalendarImageProps) {
  const { t } = useI18n();
  const { top } = month;
  if (!top || !top.movies.length) return null;
  const size = width * 0.115;
  const hidden = top.count - top.movies.length;
  const score = <><Text style={[styles.bold, styles.accent]}>★ </Text>{top.rating.toFixed(1)}</>;
  const posters = top.movies.map(movie => poster(movie, size, size * 1.5, "best"));
  const heading = { color: ink, fontSize: width * 0.034 };
  return (
    <View>
      {/* iOS에서 위쪽 테두리를 PNG로 캡처하면 선 아래에 회색 띠가 남아 단색 뷰로 그린다. */}
      <View style={{ height: 1, backgroundColor: ink, marginBottom: width * 0.025 }} />
      {top.count === 1 ? (
        <View style={styles.posters}>
          {posters}
          <View style={styles.details}>
            <Text style={heading} allowFontScaling={false}>{t("가장 좋았던 영화")}</Text>
            <Text style={[styles.bold, { color: ink, fontSize: width * 0.05 }]} numberOfLines={1} allowFontScaling={false}>
              {top.movies[0].title}
            </Text>
            <Text style={[styles.bold, heading]} allowFontScaling={false}>{score}</Text>
          </View>
        </View>
      ) : (
        <>
          <Text style={[styles.bold, heading, { marginBottom: width * 0.018 }]} allowFontScaling={false}>
            {t("가장 좋았던 영화 {count}편", { count: top.count })}{"  "}{score}
          </Text>
          <View style={styles.posters}>
            {posters}
            {hidden > 0 && <Text style={[styles.bold, heading]} allowFontScaling={false}>+{hidden}</Text>}
          </View>
        </>
      )}
    </View>
  );
}

export function CalendarImageView(props: CalendarImageProps) {
  const { t, locale } = useI18n();
  const { month, story, width, ink, line, poster } = props;
  const cellWidth = width * 0.126;
  // 6주인 달에도 요일과 스토리 최고작, 하단 서명 영역을 남긴다.
  const cellHeight = Math.min(cellWidth * 1.5, width * (story ? 0.93 : 0.83) / month.weeks.length);
  const monthName = locale === "ko" ? month.number : month.englishMonth;
  const storyDate = locale === "ko" ? t("{year}년 {month}월", { year: month.year, month: month.number }) : month.year;
  const count = <Text style={[styles.bold, styles.accent]}>{t("영화 {count}편", { count: month.count })}</Text>;
  const caption = { color: ink, fontSize: width * 0.034 };
  const overlay = { fontSize: width * 0.026 };
  return (
    <>
      {story ? (
        <View>
          <Text style={caption} allowFontScaling={false}>{storyDate}</Text>
          <Text style={[styles.bold, { color: ink, fontSize: width * 0.074 }]} allowFontScaling={false}>
            {month.englishMonth},
          </Text>
          <Text style={[styles.bold, { color: ink, fontSize: width * 0.087 }]} allowFontScaling={false}>
            {count}.
          </Text>
        </View>
      ) : (
        <View style={styles.row}>
          <Text style={[styles.bold, { color: ink, fontSize: width * 0.07 }]} allowFontScaling={false}>
            {t("{month}월", { month: monthName })} <Text style={caption}>{month.year}</Text>
          </Text>
          <Text style={[styles.bold, caption]} allowFontScaling={false}>{count}</Text>
        </View>
      )}
      <View>
        <View style={[styles.row, { marginBottom: width * 0.014 }]}>
          {weekdaysByLocale[locale].map((name, index) => (
            <Text key={name} style={[caption, styles.weekday, { width: cellWidth }, index === 0 && styles.accent]}
              allowFontScaling={false}>{name}</Text>
          ))}
        </View>
        {month.weeks.map((week, index) => (
          <View key={index} style={[styles.row, { marginBottom: 1 }]}>
            {week.map((cell, column) => {
              const size = { width: cellWidth, height: cellHeight };
              if (!cell) return <View key={column} style={size} />;
              const { movie, day, extraCount, rating } = cell;
              return (
                <View key={column} style={[size, { backgroundColor: line }]}>
                  {movie && poster(movie, cellWidth, cellHeight, String(day))}
                  <View style={[styles.row, styles.date, movie && styles.shade]}>
                    <Text style={[styles.bold, overlay, { color: movie ? "#fff" : ink }]} allowFontScaling={false}>{day}</Text>
                    {extraCount > 0 && (
                      <Text style={[styles.bold, overlay, styles.extra, { color: movie ? "#fff" : ink }]}
                        allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit>+{extraCount}</Text>
                    )}
                  </View>
                  {movie && rating !== null && (
                    <Text style={[styles.shade, styles.rating, styles.bold, overlay]} allowFontScaling={false}>
                      <Text style={styles.accent}>★ </Text>{rating.toFixed(1)}
                    </Text>
                  )}
                </View>
              );
            })}
          </View>
        ))}
      </View>
      {story && <StoryBest {...props} />}
    </>
  );
}

const styles = StyleSheet.create({
  accent: { color: accent },
  bold: { fontWeight: "800" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  weekday: { textAlign: "center", fontWeight: "600" },
  shade: { backgroundColor: "rgba(0,0,0,0.62)" },
  date: { position: "absolute", top: 0, left: 0, right: 0, padding: 2 },
  extra: { flexShrink: 1 },
  rating: { position: "absolute", bottom: 0, left: 0, right: 0, padding: 2, color: "#fff" },
  posters: { flexDirection: "row", gap: 8, alignItems: "center" },
  details: { flex: 1, gap: 2 },
});

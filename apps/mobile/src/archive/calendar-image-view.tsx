import { useI18n } from "@moviemo/i18n/client";
import type { ReactNode } from "react";
import { StyleSheet, View, type TextStyle } from "react-native";
import { Text } from "../typography";
import type { ArchiveMovie } from "@moviemo/types";
import type { CalendarSummary } from "./calendar-image";
import { weekdaysByLocale } from "./calendar";
import { accent } from "./components";

interface CalendarImageProps {
  month: CalendarSummary;
  owner: string;
  story: boolean;
  dark: boolean;
  width: number;
  height: number;
  poster: (movie: ArchiveMovie, width: number, height: number, slot: string) => ReactNode;
}

// 웹의 저장 이미지(apps/web/src/lib/month-image.ts)와 같은 좌표를 쓴다. 단위는 가로 1080px 기준이다.
const imageWidth = 1080;
const side = 48;
const contentWidth = imageWidth - side * 2;
const columnGap = 6;
const cellWidth = (contentWidth - columnGap * 6) / 7;
const maxCellHeight = 200;
const bestPosterWidth = 130;
const bestPosterHeight = 195;
const bestLineY = 1530;

const palettes = {
  light: { ink: "#161616", muted: "#8a8a90", day: "#a3a3a8", line: "#e6e6e3" },
  dark: { ink: "#fff", muted: "#8a8a90", day: "#6f6f75", line: "#2b2b2b" },
};

type Scale = (value: number) => number;

interface LabelProps {
  scale: Scale;
  baseline: number;
  size: number;
  weight: TextStyle["fontWeight"];
  color: string;
  left?: number;
  right?: number;
  width?: number;
  align?: TextStyle["textAlign"];
  shadow?: boolean;
  children: ReactNode;
}

/** 웹 캔버스처럼 글자의 밑선 위치로 배치한다. */
function Label({ scale, baseline, size, weight, color, left, right, width, align, shadow, children }: LabelProps) {
  return (
    <Text numberOfLines={1} allowFontScaling={false} style={[styles.label, {
      top: scale(baseline - size * 0.96), lineHeight: scale(size * 1.2), fontSize: scale(size), fontWeight: weight, color,
      left: left === undefined ? undefined : scale(left), right: right === undefined ? undefined : scale(right),
      width: width === undefined ? undefined : scale(width), textAlign: align,
    }, shadow && styles.shadow]}>
      {children}
    </Text>
  );
}

function Box({ scale, left, top, width, height, color, radius = 0, children }: {
  scale: Scale;
  left: number;
  top: number;
  width: number;
  height: number;
  color?: string;
  radius?: number;
  children?: ReactNode;
}) {
  return (
    <View style={[styles.box, {
      left: scale(left), top: scale(top), width: scale(width), height: scale(height),
      backgroundColor: color, borderRadius: scale(radius),
    }]}>
      {children}
    </View>
  );
}

/** "영화 3편"에서 편수 부분만 브랜드 색으로 칠한다. */
function MovieCount({ count }: { count: number }) {
  const { t } = useI18n();
  return t("영화 {count}편", { count }).split(/(\d+[^\s]*)/).map((part, index) =>
    index % 2 ? <Text key={index} style={styles.accent}>{part}</Text> : part);
}

function Header({ month, story, scale, colors }: {
  month: CalendarSummary;
  story: boolean;
  scale: Scale;
  colors: typeof palettes.light;
}) {
  const { t, locale } = useI18n();
  if (story) {
    return (
      <>
        <Label scale={scale} baseline={132} left={side} size={44} weight="600" color={colors.muted}>
          {locale === "ko" ? t("{year}년 {month}월", { year: month.year, month: month.number }) : month.year}
        </Label>
        <Label scale={scale} baseline={250} left={side} size={82} weight="700" color="#66666d">
          {month.englishMonth},
        </Label>
        <Label scale={scale} baseline={359} left={side} size={92} weight="800" color={colors.ink}>
          <MovieCount count={month.count} />.
        </Label>
      </>
    );
  }
  return (
    <>
      <Label scale={scale} baseline={156} left={side} size={108} weight="800" color={colors.ink}>
        {t("{month}월", { month: locale === "ko" ? month.number : month.englishMonth })}
        <Text style={{ fontSize: scale(34), fontWeight: "500", color: colors.muted }}>  {month.year}</Text>
      </Label>
      <Label scale={scale} baseline={156} right={side} size={40} weight="700" color={colors.ink}>
        <MovieCount count={month.count} />
      </Label>
    </>
  );
}

function StoryBest({ month, scale, colors, poster }: {
  month: CalendarSummary;
  scale: Scale;
  colors: typeof palettes.light;
  poster: CalendarImageProps["poster"];
}) {
  const { t } = useI18n();
  const { top } = month;
  if (!top || !top.movies.length) return null;
  const single = top.count === 1;
  const posterTop = bestLineY + (single ? 44 : 88);
  const textLeft = side + bestPosterWidth + 36;
  const textWidth = imageWidth - side - textLeft;
  const hidden = top.count - top.movies.length;
  const score = <><Text style={styles.accent}>★ </Text>{top.rating.toFixed(1)}</>;
  return (
    <>
      <Box scale={scale} left={side} top={bestLineY} width={contentWidth} height={3} color={colors.ink} />
      {top.movies.map((movie, index) => (
        <Box key={movie.id} scale={scale} left={side + index * (bestPosterWidth + 20)} top={posterTop}
          width={bestPosterWidth} height={bestPosterHeight} radius={10}>
          {poster(movie, scale(bestPosterWidth), scale(bestPosterHeight), "best")}
        </Box>
      ))}
      {single ? (
        <>
          <Label scale={scale} baseline={bestLineY + 98} left={textLeft} size={32} weight="600" color={colors.muted}>
            {t("가장 좋았던 영화")}
          </Label>
          <Label scale={scale} baseline={bestLineY + 166} left={textLeft} width={textWidth} size={54} weight="800" color={colors.ink}>
            {top.movies[0].title}
          </Label>
          <Label scale={scale} baseline={bestLineY + 224} left={textLeft} size={40} weight="700" color={colors.ink}>
            {score}
          </Label>
        </>
      ) : (
        <>
          <Label scale={scale} baseline={bestLineY + 60} left={side} size={36} weight="700" color={colors.ink}>
            {t("가장 좋았던 영화 {count}편", { count: top.count })}{"  "}{score}
          </Label>
          {hidden > 0 && (
            <Label scale={scale} baseline={bestLineY + 204} left={side + top.movies.length * (bestPosterWidth + 20) + 12}
              size={48} weight="700" color={colors.muted}>
              +{hidden}
            </Label>
          )}
        </>
      )}
    </>
  );
}

export function CalendarImageView({ month, owner, story, dark, width, height, poster }: CalendarImageProps) {
  const { t, locale } = useI18n();
  const scale: Scale = value => value * width / imageWidth;
  const colors = dark ? palettes.dark : palettes.light;
  const weekdayBaseline = story ? 359 + 96 : 156 + 82;
  const gridTop = weekdayBaseline + 20;
  const gridBottom = story ? 1494 : 1250;
  const rowCount = month.weeks.length;
  const cellHeight = Math.min(maxCellHeight, (gridBottom - gridTop - columnGap * (rowCount - 1)) / rowCount);
  const footerBaseline = height * imageWidth / width - 46;
  return (
    <View style={{ width, height }}>
      <Header month={month} story={story} scale={scale} colors={colors} />
      {weekdaysByLocale[locale].map((name, column) => (
        <Label key={name} scale={scale} baseline={weekdayBaseline} left={side + column * (cellWidth + columnGap)}
          width={cellWidth} align="center" size={26} weight="600" color={column === 0 ? accent : colors.muted}>
          {name}
        </Label>
      ))}
      {month.weeks.flatMap((week, row) => week.map((cell, column) => {
        if (!cell) return null;
        const { movie, day, extraCount, rating } = cell;
        const left = side + column * (cellWidth + columnGap);
        const top = gridTop + row * (cellHeight + columnGap);
        const dayColor = movie ? "#fff" : colors.day;
        return (
          <Box key={day} scale={scale} left={left} top={top} width={cellWidth} height={cellHeight}>
            {movie ? (
              <Box scale={scale} left={0} top={0} width={cellWidth} height={cellHeight} radius={10}>
                {poster(movie, scale(cellWidth), scale(cellHeight), String(day))}
              </Box>
            ) : (
              <Box scale={scale} left={0} top={0} width={cellWidth} height={2} color={colors.line} />
            )}
            <Label scale={scale} baseline={31} left={9} size={24} weight="600" color={dayColor} shadow={Boolean(movie)}>
              {day}
            </Label>
            {extraCount > 0 && (
              <Label scale={scale} baseline={31} right={9} size={24} weight="600" color={dayColor} shadow={Boolean(movie)}>
                +{extraCount}
              </Label>
            )}
            {movie && rating !== null && (
              <Label scale={scale} baseline={cellHeight - 12} left={9} size={24} weight="700" color="#fff" shadow>
                <Text style={styles.accent}>★ </Text>{rating.toFixed(1)}
              </Label>
            )}
          </Box>
        );
      }))}
      {story && <StoryBest month={month} scale={scale} colors={colors} poster={poster} />}
      <Label scale={scale} baseline={footerBaseline} left={side} size={34} weight="800" color={colors.ink}>Moviemo</Label>
      <Label scale={scale} baseline={footerBaseline} right={side} width={contentWidth / 2} align="right"
        size={28} weight="500" color={colors.muted}>
        @{owner || t("나의 계정")}
      </Label>
    </View>
  );
}

const styles = StyleSheet.create({
  accent: { color: accent },
  label: { position: "absolute", includeFontPadding: false },
  shadow: { textShadowColor: "rgba(0,0,0,0.75)", textShadowRadius: 4, textShadowOffset: { width: 0, height: 0 } },
  box: { position: "absolute", overflow: "hidden" },
});

import type { ArchiveMovie } from "./archive-movies";
import {
  ACCENT, canvasToPng, CONTENT_WIDTH, createImageCanvas, drawFooter, drawParts, drawPoster, FEED_HEIGHT, fitText,
  IMAGE_WIDTH, loadPosters, paletteFor, setFont, SIDE, STORY_HEIGHT, type ImageStyle, type Palette,
} from "./canvas-image";
import type { MonthSummary } from "./month-summary";
import { loadUiFont } from "./ui-font";

interface MonthImageInput {
  summary: MonthSummary;
  movies: ArchiveMovie[];
  userName: string;
  style: ImageStyle;
}

const COLUMN_GAP = 6;
const CELL_WIDTH = (CONTENT_WIDTH - COLUMN_GAP * 6) / 7;
const MAX_CELL_HEIGHT = 200;
const MAX_TOP_POSTERS = 4;
const STORY_LEAD_INK = "#66666d";

/** The story headline names the month in English, e.g. "December". */
function getEnglishMonthName({ year, monthNumber }: MonthSummary) {
  return new Intl.DateTimeFormat("en-US", { month: "long" }).format(new Date(year, monthNumber - 1, 1));
}

function drawHeader(ctx: CanvasRenderingContext2D, input: MonthImageInput, palette: Palette) {
  const { summary, style } = input;
  const countText = `${summary.movieCount}편`;
  if (style === "story") {
    setFont(ctx, 600, 44);
    ctx.fillStyle = palette.muted;
    ctx.fillText(`${summary.year}년 ${summary.monthNumber}월`, SIDE, 132);
    // The first line is smaller and softer so the film count stands out.
    setFont(ctx, 700, 82);
    ctx.fillStyle = STORY_LEAD_INK;
    ctx.fillText(`${getEnglishMonthName(summary)},`, SIDE, 250);
    setFont(ctx, 800, 92);
    drawParts(ctx, [["영화 ", palette.ink], [countText, ACCENT], [".", palette.ink]], SIDE, 359);
    return 359;
  }
  setFont(ctx, 800, 108);
  ctx.fillStyle = palette.ink;
  const monthText = `${summary.monthNumber}월`;
  ctx.fillText(monthText, SIDE, 156);
  const monthWidth = ctx.measureText(monthText).width;
  setFont(ctx, 500, 34);
  ctx.fillStyle = palette.muted;
  ctx.fillText(String(summary.year), SIDE + monthWidth + 18, 156);
  setFont(ctx, 700, 40);
  const countStart = IMAGE_WIDTH - SIDE - ctx.measureText(`영화 ${countText}`).width;
  drawParts(ctx, [["영화 ", palette.ink], [countText, ACCENT]], countStart, 156);
  return 156;
}

function drawCalendar(
  ctx: CanvasRenderingContext2D,
  summary: MonthSummary,
  posters: Map<string, HTMLImageElement>,
  palette: Palette,
  top: number,
  bottom: number,
) {
  setFont(ctx, 600, 26);
  ctx.textAlign = "center";
  [..."일월화수목금토"].forEach((weekday, column) => {
    ctx.fillStyle = column === 0 ? ACCENT : palette.muted;
    ctx.fillText(weekday, SIDE + column * (CELL_WIDTH + COLUMN_GAP) + CELL_WIDTH / 2, top);
  });
  ctx.textAlign = "left";

  const gridTop = top + 20;
  const rowCount = Math.ceil((summary.leadingBlankCount + summary.days.length) / 7);
  const cellHeight = Math.min(MAX_CELL_HEIGHT, (bottom - gridTop - COLUMN_GAP * (rowCount - 1)) / rowCount);

  for (const { day, coverLog, extraLogCount } of summary.days) {
    const index = summary.leadingBlankCount + day - 1;
    const x = SIDE + (index % 7) * (CELL_WIDTH + COLUMN_GAP);
    const y = gridTop + Math.floor(index / 7) * (cellHeight + COLUMN_GAP);
    const poster = coverLog && posters.get(coverLog.movieId);
    if (poster) {
      drawPoster(ctx, poster, x, y, CELL_WIDTH, cellHeight);
    } else {
      ctx.fillStyle = palette.line;
      ctx.fillRect(x, y, CELL_WIDTH, 2);
    }

    ctx.save();
    if (poster) {
      ctx.shadowColor = "rgba(0,0,0,.75)";
      ctx.shadowBlur = 8;
    }
    setFont(ctx, 600, 24);
    ctx.fillStyle = poster ? "#fff" : palette.day;
    ctx.fillText(String(day), x + 9, y + 31);
    if (extraLogCount > 0) {
      ctx.textAlign = "right";
      ctx.fillText(`+${extraLogCount}`, x + CELL_WIDTH - 9, y + 31);
      ctx.textAlign = "left";
    }
    if (poster && coverLog.rating !== null) {
      setFont(ctx, 700, 24);
      drawParts(ctx, [["★ ", ACCENT], [coverLog.rating.toFixed(1), "#fff"]], x + 9, y + cellHeight - 12);
    }
    ctx.restore();
  }
}

/** One best movie gets its title; several tied movies are shown as a row of posters. */
function drawTopMovies(
  ctx: CanvasRenderingContext2D,
  summary: MonthSummary,
  movies: ArchiveMovie[],
  posters: Map<string, HTMLImageElement>,
  palette: Palette,
) {
  const { topRating, topMovieIds } = summary;
  if (topRating === null) return;
  const lineY = 1530;
  const posterWidth = 130;
  const posterHeight = 195;
  ctx.fillStyle = palette.ink;
  ctx.fillRect(SIDE, lineY, CONTENT_WIDTH, 3);

  if (topMovieIds.length === 1) {
    const [movieId] = topMovieIds;
    const poster = posters.get(movieId);
    if (poster) drawPoster(ctx, poster, SIDE, lineY + 44, posterWidth, posterHeight);
    const textX = SIDE + posterWidth + 36;
    setFont(ctx, 600, 32);
    ctx.fillStyle = palette.muted;
    ctx.fillText("가장 좋았던 영화", textX, lineY + 98);
    setFont(ctx, 800, 54);
    ctx.fillStyle = palette.ink;
    const title = movies.find(movie => movie.id === movieId)?.title ?? "";
    ctx.fillText(fitText(ctx, title, IMAGE_WIDTH - SIDE - textX), textX, lineY + 166);
    setFont(ctx, 700, 40);
    drawParts(ctx, [["★ ", ACCENT], [topRating.toFixed(1), palette.ink]], textX, lineY + 224);
    return;
  }

  setFont(ctx, 700, 36);
  drawParts(ctx, [
    [`가장 좋았던 영화 ${topMovieIds.length}편  `, palette.ink],
    ["★ ", ACCENT],
    [topRating.toFixed(1), palette.ink],
  ], SIDE, lineY + 60);
  const shownMovieIds = topMovieIds.slice(0, MAX_TOP_POSTERS);
  shownMovieIds.forEach((movieId, index) => {
    const poster = posters.get(movieId);
    if (poster) drawPoster(ctx, poster, SIDE + index * (posterWidth + 20), lineY + 88, posterWidth, posterHeight);
  });
  const hiddenCount = topMovieIds.length - shownMovieIds.length;
  if (hiddenCount > 0) {
    setFont(ctx, 700, 48);
    ctx.fillStyle = palette.muted;
    ctx.fillText(`+${hiddenCount}`, SIDE + shownMovieIds.length * (posterWidth + 20) + 12, lineY + 204);
  }
}

export async function createMonthImage(input: MonthImageInput): Promise<Blob> {
  const { summary, movies, userName, style } = input;
  const coverMovieIds = summary.days.flatMap(day => (day.coverLog ? [day.coverLog.movieId] : []));
  const posterMovieIds = style === "story"
    ? [...coverMovieIds, ...summary.topMovieIds.slice(0, MAX_TOP_POSTERS)]
    : coverMovieIds;
  const titles = movies.filter(movie => summary.topMovieIds.includes(movie.id)).map(movie => movie.title).join("");
  const posterMovies = movies.filter(movie => posterMovieIds.includes(movie.id));
  const [posters] = await Promise.all([
    loadPosters(posterMovies, 300),
    loadUiFont(`년월일화수목금토영화편가장 좋았던★+….,@Moviemo0123456789${getEnglishMonthName(summary)}${userName}${titles}`),
  ]);

  const palette = paletteFor(style);
  const { canvas, ctx } = createImageCanvas(style === "story" ? STORY_HEIGHT : FEED_HEIGHT, palette);

  const headerBottom = drawHeader(ctx, input, palette);
  const calendarBottom = style === "story" ? 1494 : 1250;
  // The story headline gets a little more room before the calendar.
  const calendarTop = headerBottom + (style === "story" ? 96 : 82);
  drawCalendar(ctx, summary, posters, palette, calendarTop, calendarBottom);
  if (style === "story") drawTopMovies(ctx, summary, movies, posters, palette);

  drawFooter(ctx, userName, palette);

  return canvasToPng(canvas);
}

import type { ArchiveMovie } from "./archive-movies";
import type { MonthSummary } from "./month-summary";
import { loadUiFont, uiFontFamily } from "./ui-font";

export type MonthImageStyle = "white" | "black" | "story";

interface MonthImageInput {
  summary: MonthSummary;
  movies: ArchiveMovie[];
  userName: string;
  style: MonthImageStyle;
}

// Sizes are image pixels: a 4:5 feed post and a 9:16 story.
const IMAGE_WIDTH = 1080;
const FEED_HEIGHT = 1350;
const STORY_HEIGHT = 1920;
const SIDE = 48;
const COLUMN_GAP = 6;
const CONTENT_WIDTH = IMAGE_WIDTH - SIDE * 2;
const CELL_WIDTH = (CONTENT_WIDTH - COLUMN_GAP * 6) / 7;
const MAX_CELL_HEIGHT = 200;
const MAX_TOP_POSTERS = 4;
const ACCENT = "#ff4b21";
const STORY_LEAD_INK = "#66666d";

const PALETTES = {
  light: { background: "#fff", ink: "#161616", muted: "#8a8a90", day: "#a3a3a8", line: "#e6e6e3" },
  dark: { background: "#121212", ink: "#fff", muted: "#8a8a90", day: "#6f6f75", line: "#2b2b2b" },
};
type Palette = typeof PALETTES.light;

async function loadPosters(movieIds: string[], movies: ArchiveMovie[]) {
  // Reuse Next.js same-origin poster URLs so remote CORS rules cannot taint the canvas.
  const { getImageProps } = await import("next/image");
  const entries = await Promise.all([...new Set(movieIds)].map(async movieId => {
    const movie = movies.find(candidate => candidate.id === movieId);
    if (!movie) return null;
    const poster = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.crossOrigin = "anonymous";
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error(`〈${movie.title}〉 포스터를 읽지 못했어요. 다시 시도해 주세요.`));
      image.src = getImageProps({ src: movie.poster, alt: movie.title, width: 300, height: 450 }).props.src;
    });
    return [movieId, poster] as const;
  }));
  return new Map(entries.filter(entry => entry !== null));
}

/** The story headline names the month in English, e.g. "December". */
function getEnglishMonthName({ year, monthNumber }: MonthSummary) {
  return new Intl.DateTimeFormat("en-US", { month: "long" }).format(new Date(year, monthNumber - 1, 1));
}

function setFont(ctx: CanvasRenderingContext2D, weight: number, size: number) {
  ctx.font = `${weight} ${size}px ${uiFontFamily}`;
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let shortened = text;
  while (shortened && ctx.measureText(`${shortened}…`).width > maxWidth) shortened = shortened.slice(0, -1);
  return `${shortened}…`;
}

/** Draws text in several colours on one baseline. */
function drawParts(ctx: CanvasRenderingContext2D, parts: [string, string][], x: number, y: number) {
  let nextX = x;
  for (const [text, color] of parts) {
    ctx.fillStyle = color;
    ctx.fillText(text, nextX, y);
    nextX += ctx.measureText(text).width;
  }
}

function drawPoster(ctx: CanvasRenderingContext2D, poster: HTMLImageElement, x: number, y: number, width: number, height: number) {
  const cropWidth = Math.min(poster.width, poster.height * width / height);
  const cropHeight = cropWidth * height / width;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, 10);
  ctx.clip();
  ctx.drawImage(poster, (poster.width - cropWidth) / 2, (poster.height - cropHeight) / 2, cropWidth, cropHeight, x, y, width, height);
  ctx.restore();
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
  const [posters] = await Promise.all([
    loadPosters(posterMovieIds, movies),
    loadUiFont(`년월일화수목금토영화편가장 좋았던★+….,@Moviemo0123456789${getEnglishMonthName(summary)}${userName}${titles}`),
  ]);

  const canvas = document.createElement("canvas");
  canvas.width = IMAGE_WIDTH;
  canvas.height = style === "story" ? STORY_HEIGHT : FEED_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("이미지 저장을 지원하지 않는 브라우저예요.");
  const palette = style === "black" ? PALETTES.dark : PALETTES.light;
  ctx.fillStyle = palette.background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const headerBottom = drawHeader(ctx, input, palette);
  const calendarBottom = style === "story" ? 1494 : 1250;
  // The story headline gets a little more room before the calendar.
  const calendarTop = headerBottom + (style === "story" ? 96 : 82);
  drawCalendar(ctx, summary, posters, palette, calendarTop, calendarBottom);
  if (style === "story") drawTopMovies(ctx, summary, movies, posters, palette);

  const footerY = canvas.height - 46;
  setFont(ctx, 850, 34);
  ctx.fillStyle = palette.ink;
  ctx.fillText("Moviemo", SIDE, footerY);
  setFont(ctx, 500, 28);
  ctx.fillStyle = palette.muted;
  ctx.textAlign = "right";
  ctx.fillText(fitText(ctx, `@${userName}`, CONTENT_WIDTH / 2), IMAGE_WIDTH - SIDE, footerY);

  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error("이미지를 만들지 못했어요."))), "image/png"));
}

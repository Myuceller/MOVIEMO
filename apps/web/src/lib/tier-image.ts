import type { TierListContent } from "@/types/tier-list";
import {
  ACCENT, canvasToPng, CONTENT_WIDTH, createImageCanvas, drawFooter, drawParts, drawPoster, FEED_HEIGHT,
  IMAGE_WIDTH, loadPosters, paletteFor, setFont, SIDE, STORY_HEIGHT, type ImageStyle, type Palette, type PostersByMovieId,
} from "./canvas-image";
import { layoutTierImage, NAME_PADDING_X, POSTER_GAP, ROW_BORDER, wrapText, type TierImageLayout } from "./tier-image-layout";
import { loadUiFont } from "./ui-font";

interface TierImageInput {
  content: TierListContent;
  userName: string;
  style: ImageStyle;
}

// The same pastel colours as the board on screen.
const RANK_COLORS = ["#f5c5b9", "#f7d6b2", "#f6e5b4", "#cce6d3", "#c9dfea", "#ded6ef", "#e5dce0"];
const RANK_INK = "#161616";
const ROWS_TOP_BORDER = 3;
/** Room below the rows for the footer. */
const FEED_BOTTOM = 104;
const STORY_BOTTOM = 120;
// With few movies posters grow to fill the image. 200 still keeps four in a line.
const FEED_MAX_POSTER_WIDTH = 200;
const STORY_MAX_POSTER_WIDTH = 260;

/** Movies that are on the board, grouped like its rows. Unranked movies are left out of the image. */
export function getRankedRows({ ranks, items }: TierListContent) {
  return ranks.map(rank => ({
    name: rank.name,
    movies: items.filter(item => item.rankId === rank.id).map(item => item.movie),
  }));
}

/** Draws the title block and returns where the rows start. */
function drawHeader(ctx: CanvasRenderingContext2D, title: string, movieCount: number, style: ImageStyle, palette: Palette) {
  const isStory = style === "story";
  const isLongTitle = title.length > 16;
  const storySize = isLongTitle ? 64 : 92;
  const feedSize = isLongTitle ? 52 : 72;
  const size = isStory ? storySize : feedSize;

  setFont(ctx, 700, 40);
  const countText = `${movieCount}편`;
  const countWidth = ctx.measureText(`영화 ${countText}`).width;
  const titleWidth = isStory ? CONTENT_WIDTH : CONTENT_WIDTH - countWidth - 32;
  if (isStory) {
    setFont(ctx, 600, 44);
    ctx.fillStyle = palette.muted;
    ctx.fillText(`영화 ${countText}`, SIDE, 150);
  }

  setFont(ctx, 800, size);
  ctx.fillStyle = palette.ink;
  const lines = wrapText(title, titleWidth, text => ctx.measureText(text).width);
  const firstBaseline = isStory ? 168 + size : 56 + size;
  const lastBaseline = firstBaseline + (lines.length - 1) * size * 1.15;
  lines.forEach((line, index) => ctx.fillText(line, SIDE, firstBaseline + index * size * 1.15));

  if (!isStory) {
    setFont(ctx, 700, 40);
    drawParts(ctx, [["영화 ", palette.ink], [countText, ACCENT]], IMAGE_WIDTH - SIDE - countWidth, lastBaseline);
  }
  return Math.ceil(lastBaseline + (isStory ? 76 : 58));
}

function drawRows(
  ctx: CanvasRenderingContext2D,
  rows: ReturnType<typeof getRankedRows>,
  layout: TierImageLayout,
  posters: PostersByMovieId,
  palette: Palette,
  top: number,
) {
  const { rankWidth, nameSize, posterWidth, postersPerLine } = layout;
  const posterHeight = posterWidth * 1.5;
  ctx.fillStyle = palette.ink;
  ctx.fillRect(SIDE, top - ROWS_TOP_BORDER, CONTENT_WIDTH, ROWS_TOP_BORDER);

  let y = top;
  rows.forEach((row, rowIndex) => {
    const { height, nameLines } = layout.rows[rowIndex];
    const innerHeight = height - ROW_BORDER;
    ctx.fillStyle = RANK_COLORS[rowIndex % RANK_COLORS.length];
    ctx.fillRect(SIDE, y, rankWidth, innerHeight);

    setFont(ctx, 800, nameSize);
    ctx.fillStyle = RANK_INK;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const lineHeight = nameSize * 1.25;
    const firstLineY = y + innerHeight / 2 - (nameLines.length - 1) * lineHeight / 2;
    nameLines.forEach((line, index) =>
      ctx.fillText(line, SIDE + rankWidth / 2, firstLineY + index * lineHeight, rankWidth - NAME_PADDING_X));
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";

    row.movies.forEach((movie, index) => {
      const poster = posters.get(movie.id);
      if (!poster) return;
      const x = SIDE + rankWidth + 10 + (index % postersPerLine) * (posterWidth + POSTER_GAP);
      const posterY = y + POSTER_GAP + Math.floor(index / postersPerLine) * (posterHeight + POSTER_GAP);
      drawPoster(ctx, poster, x, posterY, posterWidth, posterHeight);
    });

    ctx.fillStyle = palette.line;
    ctx.fillRect(SIDE, y + innerHeight, CONTENT_WIDTH, ROW_BORDER);
    y += height;
  });
}

export async function createTierImage({ content, userName, style }: TierImageInput): Promise<Blob> {
  const rows = getRankedRows(content);
  const rankedMovies = rows.flatMap(row => row.movies);
  const names = rows.map(row => row.name).join("");
  const [posters] = await Promise.all([
    // Posters are small here, so a smaller source keeps long lists light.
    loadPosters(rankedMovies, 342),
    loadUiFont(`영화편….,@Moviemo0123456789${content.title}${names}${userName}`),
  ]);

  const palette = paletteFor(style);
  const baseHeight = style === "story" ? STORY_HEIGHT : FEED_HEIGHT;
  const bottom = style === "story" ? STORY_BOTTOM : FEED_BOTTOM;

  // Lay out on a scratch canvas first: a very full list makes the image taller.
  const measuring = createImageCanvas(baseHeight, palette);
  const rowsTop = drawHeader(measuring.ctx, content.title, rankedMovies.length, style, palette);
  const layout = layoutTierImage({
    rows: rows.map(row => ({ name: row.name, movieCount: row.movies.length })),
    contentWidth: CONTENT_WIDTH,
    availableHeight: baseHeight - rowsTop - bottom,
    maxPosterWidth: style === "story" ? STORY_MAX_POSTER_WIDTH : FEED_MAX_POSTER_WIDTH,
    measure: (text, fontSize) => {
      setFont(measuring.ctx, 800, fontSize);
      return measuring.ctx.measureText(text).width;
    },
  });

  const { canvas, ctx } = createImageCanvas(Math.max(baseHeight, rowsTop + layout.height + bottom), palette);
  drawHeader(ctx, content.title, rankedMovies.length, style, palette);
  drawRows(ctx, rows, layout, posters, palette, rowsTop);
  drawFooter(ctx, userName, palette);

  return canvasToPng(canvas);
}

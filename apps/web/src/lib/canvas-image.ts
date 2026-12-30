/** Drawing helpers shared by the images people save and post (calendar, tier list). */
import type { ArchiveMovie } from "./archive-movies";
import { loadCanvasPoster, type PosterWidth } from "./canvas-poster";
import { wrapText } from "./tier-image-layout";
import { loadUiFont, uiFontFamily } from "./ui-font";

export type ImageStyle = "white" | "black" | "story";

// Sizes are image pixels: a 4:5 feed post and a 9:16 story.
export const IMAGE_WIDTH = 1080;
export const FEED_HEIGHT = 1350;
export const STORY_HEIGHT = 1920;
export const SIDE = 48;
export const CONTENT_WIDTH = IMAGE_WIDTH - SIDE * 2;
export const ACCENT = "#ff4b21";

export const PALETTES = {
  light: { background: "#fff", ink: "#161616", muted: "#8a8a90", day: "#a3a3a8", line: "#e6e6e3" },
  dark: { background: "#121212", ink: "#fff", muted: "#8a8a90", day: "#6f6f75", line: "#2b2b2b" },
};
export type Palette = typeof PALETTES.light;

export function paletteFor(style: ImageStyle): Palette {
  return style === "black" ? PALETTES.dark : PALETTES.light;
}

type CanvasPoster = { title: string; image: HTMLImageElement | null };
export type PostersByMovieId = Map<string, CanvasPoster>;

export async function loadPosters(movies: ArchiveMovie[], width: PosterWidth): Promise<PostersByMovieId> {
  const moviesById = new Map(movies.map(movie => [movie.id, movie]));
  const entries = await Promise.all([...moviesById.values()].map(async movie => {
    const image = await loadCanvasPoster(movie.poster, width);
    return [movie.id, { image, title: movie.title }] as const;
  }));
  const missingTitles = entries.flatMap(([, poster]) => poster.image ? [] : [poster.title]);
  if (missingTitles.length) await loadUiFont(missingTitles.join("") + "…");
  return new Map(entries);
}

export function createImageCanvas(height: number, palette: Palette) {
  const canvas = document.createElement("canvas");
  canvas.width = IMAGE_WIDTH;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("이미지 저장을 지원하지 않는 브라우저예요.");
  ctx.fillStyle = palette.background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, ctx };
}

export function setFont(ctx: CanvasRenderingContext2D, weight: number, size: number) {
  ctx.font = `${weight} ${size}px ${uiFontFamily}`;
}

export function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let shortened = text;
  while (shortened && ctx.measureText(`${shortened}…`).width > maxWidth) shortened = shortened.slice(0, -1);
  return `${shortened}…`;
}

/** Draws text in several colours on one baseline. */
export function drawParts(ctx: CanvasRenderingContext2D, parts: [string, string][], x: number, y: number) {
  let nextX = x;
  for (const [text, color] of parts) {
    ctx.fillStyle = color;
    ctx.fillText(text, nextX, y);
    nextX += ctx.measureText(text).width;
  }
}

function drawPosterTitle(ctx: CanvasRenderingContext2D, title: string, width: number, height: number) {
  ctx.fillStyle = "#303038";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const fontSize = Math.round(width * 0.15);
  setFont(ctx, 700, fontSize);
  const textWidth = width * 0.88;
  const lines = wrapText(title, textWidth, text => ctx.measureText(text).width);
  const visibleLines = lines.slice(0, 3);
  if (lines.length > 3) visibleLines[2] = fitText(ctx, lines[2] + "…", textWidth);
  const lineHeight = fontSize * 1.3;
  const firstY = (height - (visibleLines.length - 1) * lineHeight) / 2;
  visibleLines.forEach((line, index) => ctx.fillText(line, width / 2, firstY + index * lineHeight));
}

export function drawPoster(
  ctx: CanvasRenderingContext2D,
  poster: CanvasPoster,
  x: number,
  y: number,
  width: number,
  height: number,
  cornerRadius = Math.min(10, width * 0.1),
) {
  ctx.save();
  ctx.translate(x, y);
  if (cornerRadius > 0) {
    ctx.beginPath();
    ctx.roundRect(0, 0, width, height, cornerRadius);
    ctx.clip();
  }
  const { image, title } = poster;
  if (image) {
    const cropWidth = Math.min(image.width, image.height * width / height);
    const cropHeight = cropWidth * height / width;
    ctx.drawImage(image, (image.width - cropWidth) / 2, (image.height - cropHeight) / 2, cropWidth, cropHeight, 0, 0, width, height);
  } else {
    drawPosterTitle(ctx, title, width, height);
  }
  ctx.restore();
}

/** The service name and the owner along the bottom edge. */
export function drawFooter(ctx: CanvasRenderingContext2D, userName: string, palette: Palette) {
  const footerY = ctx.canvas.height - 46;
  setFont(ctx, 850, 34);
  ctx.fillStyle = palette.ink;
  ctx.fillText("Moviemo", SIDE, footerY);
  setFont(ctx, 500, 28);
  ctx.fillStyle = palette.muted;
  ctx.textAlign = "right";
  ctx.fillText(fitText(ctx, `@${userName}`, CONTENT_WIDTH / 2), IMAGE_WIDTH - SIDE, footerY);
  ctx.textAlign = "left";
}

export function canvasToPng(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error("이미지를 만들지 못했어요."))), "image/png"));
}

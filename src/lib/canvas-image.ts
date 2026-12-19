/** Drawing helpers shared by the images people save and post (calendar, tier list). */
import type { ArchiveMovie } from "./archive-movies";
import { uiFontFamily } from "./ui-font";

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

/** Posters keyed by movie id. `sourceWidth` is the size requested from the image optimizer. */
export async function loadPosters(movies: ArchiveMovie[], sourceWidth: number) {
  // Reuse Next.js same-origin poster URLs so remote CORS rules cannot taint the canvas.
  const { getImageProps } = await import("next/image");
  const entries = await Promise.all(movies.map(async movie => {
    const poster = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.crossOrigin = "anonymous";
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error(`〈${movie.title}〉 포스터를 읽지 못했어요. 다시 시도해 주세요.`));
      image.src = getImageProps({ src: movie.poster, alt: movie.title, width: sourceWidth, height: sourceWidth * 1.5 }).props.src;
    });
    return [movie.id, poster] as const;
  }));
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

export function drawPoster(ctx: CanvasRenderingContext2D, poster: HTMLImageElement, x: number, y: number, width: number, height: number) {
  const cropWidth = Math.min(poster.width, poster.height * width / height);
  const cropHeight = cropWidth * height / width;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, Math.min(10, width * 0.1));
  ctx.clip();
  ctx.drawImage(poster, (poster.width - cropWidth) / 2, (poster.height - cropHeight) / 2, cropWidth, cropHeight, x, y, width, height);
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

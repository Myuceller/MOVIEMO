import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { ApiError } from "@/server/http/errors";
import { getMovie } from "@/server/movies/service";
import type { Locale } from "@moviemo/i18n";
import { parseMovieId, parseMovieLanguage } from "@/server/movies/validation";

// Matches the poster frame in scripts/share-cards.html. Never crop the poster.
const frame = { left: 740, top: 63, width: 336, height: 504 };

// Next runs in apps/web locally. A serverless function can start at the repository root.
async function readTemplate(locale: Locale) {
  const file = locale === "en" ? "films-en.jpg" : "films.jpg";
  try {
    return await readFile(join(process.cwd(), "public/share", file));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return readFile(join(process.cwd(), "apps/web/public/share", file));
  }
}

async function renderMovieCard(template: Buffer, poster: string, signal: AbortSignal) {
  // The TMDB mapper only returns validated w500 URLs, never a URL from the incoming request.
  const response = await fetch(poster, { redirect: "error", signal, next: { revalidate: 3600 } });
  if (!response.ok) return null;

  const posterBytes = await sharp(await response.arrayBuffer(), { limitInputPixels: 4_000_000 })
    .resize(frame.width, frame.height, { fit: "contain", background: "#16161c" })
    .toBuffer();
  return sharp(template)
    .composite([{ input: posterBytes, left: frame.left, top: frame.top }])
    .jpeg({ quality: 92 })
    .toBuffer();
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let movieId: number;
  let language: Locale;
  try {
    movieId = parseMovieId(id);
    language = parseMovieLanguage(new URL(request.url).searchParams);
  } catch {
    return new Response(null, { status: 404 });
  }

  const template = await readTemplate(language);
  let card: Buffer | null = null;
  try {
    // The movie and its poster share one time budget for the link scraper.
    const signal = AbortSignal.timeout(3500);
    const movie = await getMovie(movieId, language, signal);
    if (movie.poster) card = await renderMovieCard(template, movie.poster, signal);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return new Response(null, { status: 404 });
    // A temporary TMDB or image decoding failure should still produce a usable preview.
  }

  return new Response(new Uint8Array(card ?? template), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": card ? "public, max-age=3600, s-maxage=3600" : "public, max-age=60",
    },
  });
}

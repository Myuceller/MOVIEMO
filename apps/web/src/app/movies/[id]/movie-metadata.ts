import { getTranslator, type Locale } from "@moviemo/i18n";
import { publicPageMetadata } from "@/lib/public-metadata";
import { siteUrl } from "@/lib/site-url";
import type { MovieDetail } from "@/types/movie";

function getSynopsis(movie: MovieDetail) {
  const synopsis = movie.description.trim();
  const t = getTranslator("en");
  const placeholder = t("아직 등록된 줄거리가 없습니다.");
  if (!synopsis || synopsis === placeholder || synopsis === "아직 등록된 줄거리가 없습니다.") {
    return undefined;
  }
  return synopsis;
}

export function buildMovieMetadata(movie: MovieDetail, locale: Locale = "ko") {
  const t = getTranslator(locale);
  const year = movie.year ? ` (${movie.year})` : "";
  const synopsis = getSynopsis(movie);
  const characters = Array.from(synopsis?.replace(/\s+/g, " ") ?? "");
  const summary = characters.length > 160 ? characters.slice(0, 159).join("").trimEnd() + "…" : characters.join("");
  const description = summary ||
    t("영화 ‘{title}’의 작품 정보를 확인하고 나만의 별점과 감상을 기록해 보세요.", { title: movie.title });

  const path = `/movies/${movie.id}`;
  const language = locale === "en" ? "?language=en" : "";
  return publicPageMetadata({
    locale,
    title: t("{title}{year} — 영화 정보와 감상 기록", { title: movie.title, year }),
    description,
    shareTitle: `${movie.title}${year}`,
    path,
    card: "films",
    image: movie.poster ? {
      url: `${siteUrl}${path}/share${language}`,
      alt: t("{title} 포스터와 무비모 영화 기록", { title: movie.title }),
    } : undefined,
  });
}

export function buildMovieStructuredData(movie: MovieDetail, locale: Locale = "ko") {
  const t = getTranslator(locale);
  const directors = movie.director?.split(", ").map(name => ({ "@type": "Person", name }));
  return {
    "@context": "https://schema.org",
    "@type": "Movie",
    url: `${siteUrl}/movies/${movie.id}`,
    name: movie.title,
    alternateName: movie.originalTitle && movie.originalTitle !== movie.title ? movie.originalTitle : undefined,
    datePublished: movie.year?.toString(),
    director: directors,
    duration: movie.runtime ? `PT${movie.runtime}M` : undefined,
    genre: movie.genres.length ? movie.genres.map(genre => t(genre)) : undefined,
    image: movie.poster ?? undefined,
    description: getSynopsis(movie),
  };
}

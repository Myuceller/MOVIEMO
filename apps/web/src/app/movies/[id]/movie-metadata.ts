import { publicPageMetadata } from "@/lib/public-metadata";
import { siteUrl } from "@/lib/site-url";
import type { MovieDetail } from "@/types/movie";

function getSynopsis(movie: MovieDetail) {
  const synopsis = movie.description.trim();
  return synopsis && synopsis !== "아직 등록된 줄거리가 없습니다." ? synopsis : undefined;
}

export function buildMovieMetadata(movie: MovieDetail) {
  const year = movie.year ? ` (${movie.year})` : "";
  const synopsis = getSynopsis(movie);
  const description = synopsis?.slice(0, 160) ||
    `영화 ‘${movie.title}’의 작품 정보를 확인하고 나만의 별점과 감상을 기록해 보세요.`;

  return publicPageMetadata({
    title: `${movie.title}${year} — 영화 정보와 감상 기록`,
    description,
    path: `/movies/${movie.id}`,
    image: movie.poster ? { url: movie.poster, alt: `${movie.title} 포스터` } : undefined,
  });
}

export function buildMovieStructuredData(movie: MovieDetail) {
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
    genre: movie.genres.length ? movie.genres : undefined,
    image: movie.poster ?? undefined,
    description: getSynopsis(movie),
  };
}

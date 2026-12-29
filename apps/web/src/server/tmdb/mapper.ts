import "server-only";
import { TMDB_MOVIE_GENRES } from "@moviemo/domain";
import { getTranslator, type Locale } from "@moviemo/i18n";
import type { Movie, MovieDetail } from "@/types/movie";
import type { TmdbGenre, TmdbMovie, TmdbMovieDetail, TmdbMovieListItem } from "./schemas";

// 장르 이름은 저장된 관람 기록과 추천·업적 집계의 비교 키다. 장르 번역은 화면에서만 적용한다.
const storedGenresById = new Map(TMDB_MOVIE_GENRES.map(genre => [genre.id, genre.name]));

function getStoredGenreName(genre: TmdbGenre, language: Locale) {
  if (language === "ko") {
    return genre.name;
  }
  return storedGenresById.get(genre.id) ?? genre.name;
}

export function createMovieListMapper(genres: TmdbGenre[], language: Locale) {
  const genreNamesById = new Map(genres.map(genre => [genre.id, getStoredGenreName(genre, language)]));
  return (movie: TmdbMovieListItem) => {
    const names = movie.genre_ids.flatMap(genreId => genreNamesById.get(genreId) ?? []);
    return mapMovie(movie, names, language);
  };
}

function mapMovie(movie: TmdbMovie, genres: string[], language: Locale): Movie {
  const t = getTranslator(language);
  const year = movie.release_date?.match(/^(\d{4})-\d{2}-\d{2}$/)?.[1];
  // TMDB 파일 경로만 허용합니다. 누락되거나 잘못된 경로는 UI의 대체 표시로 처리합니다.
  const poster = movie.poster_path && /^\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(movie.poster_path)
    ? `https://image.tmdb.org/t/p/w500${movie.poster_path}`
    : null;

  return {
    id: String(movie.id),
    title: movie.title.trim() || movie.original_title,
    originalTitle: movie.original_title,
    year: year ? Number(year) : null,
    genres,
    rating: movie.vote_count > 0 ? Math.round(movie.vote_average * 5) / 10 : null,
    poster,
    description: movie.overview?.trim() || t("아직 등록된 줄거리가 없습니다."),
    source: "tmdb",
  };
}

export function mapMovieDetail(movie: TmdbMovieDetail, language: Locale): MovieDetail {
  const genres = movie.genres.map(genre => getStoredGenreName(genre, language));
  return {
    ...mapMovie(movie, genres, language),
    director: movie.credits.crew.filter((person) => person.job === "Director").map((person) => person.name).join(", ") || null,
    runtime: movie.runtime || null,
  };
}

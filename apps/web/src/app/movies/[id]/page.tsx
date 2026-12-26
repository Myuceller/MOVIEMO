import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getMovie } from "@/server/movies/service";
import { parseMovieId } from "@/server/movies/validation";
import { ApiError } from "@/server/http/errors";
import { BackLink } from "@/components/layout/back-link";
import { PublicLayout } from "@/components/public/public-layout";
import { MovieWatchAvailability } from "@/components/movies/movie-watch-availability";
import styles from "@/components/public/public.module.css";
type Props = { params: Promise<{ id: string }> };
const read = cache(async (id: string) => {
  try { return await getMovie(parseMovieId(id)); }
  catch (error) { if (error instanceof ApiError && [400, 404].includes(error.status)) notFound(); throw error; }
});
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const movie = await read((await params).id);
  return { title: `${movie.title}${movie.year ? ` (${movie.year})` : ""} — 영화 정보와 감상 기록`, description: movie.description.slice(0, 160) || `${movie.title}의 영화 정보를 보고 나만의 별점과 감상을 남겨보세요.`, alternates: { canonical: `/movies/${movie.id}` }, openGraph: { title: movie.title, description: movie.description.slice(0,160), url: `/movies/${movie.id}`, ...(movie.poster ? { images: [movie.poster] } : {}) } };
}
export default async function MoviePage({ params }: Props) {
  const movie = await read((await params).id);
  return <PublicLayout><main id="main" className={styles.page}>
    <BackLink href="/films" className={styles.backLink}>
      <ArrowLeft size={16} aria-hidden="true" />돌아가기
    </BackLink>
    <article className={styles.detail}>
    {movie.poster && <Image
      src={movie.poster}
      alt={`${movie.title} 포스터`}
      width={280}
      height={420}
      sizes="(max-width: 760px) 180px, 280px"
      loading="eager"
      fetchPriority="high"
    />}
    <div><p className={styles.eyebrow}>{movie.originalTitle}</p><h1>{movie.title}</h1><dl className={styles.facts}><div><dt>개봉 연도</dt><dd>{movie.year ?? "미정"}</dd></div><div><dt>감독</dt><dd>{movie.director ?? "정보 없음"}</dd></div><div><dt>상영 시간</dt><dd>{movie.runtime ? `${movie.runtime}분` : "정보 없음"}</dd></div><div><dt>장르</dt><dd>{movie.genres.join(" / ") || "정보 없음"}</dd></div></dl><h2>줄거리</h2><p className={styles.description}>{movie.description || "아직 등록된 줄거리가 없습니다."}</p>
      <div className={styles.write}>
        <h2>이 영화, 어떻게 기억하나요?</h2>
        <p>나의 별점과 감상을 남기려면 로그인해 주세요.</p>
        <Link
          className={styles.primary}
          href={`/app?movie=${encodeURIComponent(movie.id)}&action=record#discover`}
        >
          별점·감상 기록하기 ↗
        </Link>
      </div>
      {/* 시청처 수와 요금 표시 여부에 따라 결과 높이가 달라져도 기록 버튼은 움직이지 않는다. */}
      <MovieWatchAvailability movieId={movie.id} title={movie.title} />
    </div></article></main></PublicLayout>;
}

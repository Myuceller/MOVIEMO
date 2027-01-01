import { getServerI18n } from "@/lib/i18n-server";
import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { BackIcon } from "@/components/ui/back-icon";
import { serializeJsonLd } from "@/lib/public-metadata";
import { getPublicMovie } from "@/server/movies/public-movie";
import { parseMovieId } from "@/server/movies/validation";
import { ApiError } from "@/server/http/errors";
import { BackLink } from "@/components/layout/back-link";
import { MovieLinks } from "@/components/public/movie-links";
import { PublicLayout } from "@/components/public/public-layout";
import { MovieWatchAvailability } from "@/components/movies/movie-watch-availability";
import { buildMovieMetadata, buildMovieStructuredData } from "./movie-metadata";
import styles from "@/components/public/public.module.css";
type Props = { params: Promise<{ id: string }> };
const read = cache(async (id: string) => {
  const { locale } = await getServerI18n();
  try { return await getPublicMovie(parseMovieId(id), locale); }
  catch (error) { if (error instanceof ApiError && [400, 404].includes(error.status)) notFound(); throw error; }
});
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { movie } = await read((await params).id);
  const { locale } = await getServerI18n();
  return buildMovieMetadata(movie, locale);
}
export default async function MoviePage({ params }: Props) {
  const { locale, t } = await getServerI18n();
  const { movie, relatedMovies } = await read((await params).id);
  return <PublicLayout><main id="main" className={styles.page}>
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(buildMovieStructuredData(movie, locale)) }}
    />
    <BackLink href="/films" className={styles.backLink}>
      <BackIcon />{t("돌아가기")}
    </BackLink>
    <article className={styles.detail}>
    {movie.poster && <Image
      src={movie.poster}
      alt={t("{title} 포스터", { title: movie.title })}
      width={280}
      height={420}
      sizes="(max-width: 760px) 180px, 280px"
      loading="eager"
      fetchPriority="high"
    />}
    <div><p className={styles.eyebrow}>{movie.originalTitle}</p><h1>{movie.title}</h1><dl className={styles.facts}><div><dt>{t("개봉 연도")}</dt><dd>{movie.year ?? t("개봉 연도 미정")}</dd></div><div><dt>{t("감독")}</dt><dd>{movie.director ?? t("정보 없음")}</dd></div><div><dt>{t("상영 시간")}</dt><dd>{movie.runtime ? t("{runtime}분", { runtime: movie.runtime }) : t("정보 없음")}</dd></div><div><dt>{t("장르")}</dt><dd>{movie.genres.map(genre => t(genre)).join(" / ") || t("정보 없음")}</dd></div></dl><h2>{t("줄거리")}</h2><p className={styles.description}>{movie.description || t("아직 등록된 줄거리가 없습니다.")}</p>
      <div className={styles.write}>
        <h2>{t("이 영화, 어떻게 기억하나요?")}</h2>
        <p>{t("나의 별점과 감상을 남기려면 로그인해 주세요.")}</p>
        <Link
          className={styles.primary}
          href={`/app?movie=${encodeURIComponent(movie.id)}&action=record#discover`}
        >
          {t("별점·감상 기록하기 ↗")}
        </Link>
      </div>
      {/* 시청처 수와 요금 표시 여부에 따라 결과 높이가 달라져도 기록 버튼은 움직이지 않는다. */}
      <MovieWatchAvailability movieId={movie.id} title={movie.title} />
    </div></article>
    {relatedMovies.length > 0 && (
      <MovieLinks heading={t("함께 볼 만한 영화")} movies={relatedMovies} />
    )}
  </main></PublicLayout>;
}

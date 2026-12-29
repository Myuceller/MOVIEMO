import { getServerI18n } from "@/lib/i18n-server";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { PublicLayout } from "@/components/public/public-layout";
import { publicPageMetadata } from "@/lib/public-metadata";
import { getMovies } from "@/server/movies/service";
import { parseMovieListParams } from "@/server/movies/validation";
import { notFound } from "next/navigation";
import styles from "@/components/public/public.module.css";

// Match the public poster grid's padding, column gaps, and maximum width.
const posterSizes = "(max-width: 760px) calc(50vw - 31px), (max-width: 1000px) calc(25vw - 27px), (max-width: 1200px) calc(20vw - 25.6px), 215px";

type Props = { searchParams: Promise<{ query?: string; page?: string }> };
async function parameters(searchParams: Props["searchParams"]) {
  const input = await searchParams;
  if (typeof input.query !== "undefined" && typeof input.query !== "string" || typeof input.page !== "undefined" && typeof input.page !== "string") notFound();
  try { return parseMovieListParams(new URLSearchParams({ query: input.query || "", page: input.page || "1" })); } catch { notFound(); }
}
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { locale, t } = await getServerI18n();
  const { query, page } = await parameters(searchParams);
  if (query) {
    return {
      title: t("‘{query}’ 영화 검색 결과", { query }),
      description: t("영화 제목으로 작품을 찾고 줄거리와 개봉 연도, 장르를 확인하세요."),
      robots: { index: false, follow: true },
    };
  }

  const pageLabel = page > 1 ? t(" · {page}페이지", { page }) : "";
  return publicPageMetadata({
    locale,
    title: t("인기 영화 둘러보기 · 영화 검색{pageLabel}", { pageLabel }),
    description: t("인기 영화를 포스터로 둘러보거나 영화 제목으로 검색하세요. 줄거리와 감독, 장르를 확인하고 본 영화에 별점과 감상을 남겨보세요."),
    path: page > 1 ? `/films?page=${page}` : "/films",
  });
}
export default async function FilmsPage({ searchParams }: Props) {
  const { locale, region, t } = await getServerI18n();
  const params = await parameters(searchParams);
  const result = await getMovies({ ...params, language: locale, region });
  const href = (page: number) => `/films?${new URLSearchParams({ ...(params.query ? { query: params.query } : {}), page: String(page) })}`;
  return <PublicLayout><main id="main" className={`${styles.page} ${styles.catalogPage}`}><p className={styles.eyebrow}>FIND YOUR NEXT SCENE</p><h1>{params.query ? t("‘{query}’ 검색 결과", { query: params.query }) : t("다음 장면을 골라볼까요?")}</h1><p className={styles.intro}>{t("영화 정보는 로그인 없이. 나의 별점과 감상은 로그인 후 기록하세요.")}</p>
    <form action="/films" role="search" className={styles.search}><label htmlFor="movie-query" className="sr-only">{t("영화 검색")}</label><input id="movie-query" name="query" type="search" maxLength={100} defaultValue={params.query} placeholder={t("영화 제목 검색")} /><button type="submit">{t("검색")}</button></form>
    <div className={styles.grid}>
      {result.data.map((movie, index) => (
        <article className={styles.card} key={movie.id}>
          <Link href={`/movies/${movie.id}`} prefetch={false}>
            {movie.poster && <Image
              src={movie.poster}
              alt={t("{title} 포스터", { title: movie.title })}
              width={220}
              height={330}
              sizes={posterSizes}
              quality={65}
              loading={index < 2 ? "eager" : "lazy"}
              fetchPriority={index < 2 ? "high" : undefined}
            />}
            <h2>{movie.title}</h2>
          </Link>
          <p>{movie.year ?? t("개봉일 미정")} · {movie.genres.map(genre => t(genre)).join(" / ")}</p>
        </article>
      ))}
    </div>
    {!result.data.length && <p className={styles.empty}>{t("검색 결과가 없어요. 다른 영화 제목을 입력해 보세요.")}</p>}
    <nav className={styles.pages} aria-label={t("영화 목록 페이지")}>{params.page > 1 && <Link href={href(params.page - 1)}>{t("이전 페이지")}</Link>}<span>{params.page} / {Math.max(1, result.pagination.totalPages)}</span>{params.page < result.pagination.totalPages && <Link href={href(params.page + 1)}>{t("다음 페이지")}</Link>}</nav>
  </main></PublicLayout>;
}

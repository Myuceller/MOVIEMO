import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { PublicLayout } from "@/components/public/public-layout";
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
  const { query, page } = await parameters(searchParams);
  return { title: query ? `${query} 영화 검색` : "영화 둘러보기", description: "로그인 없이 영화 정보와 줄거리를 살펴보고 다음에 볼 영화를 찾아보세요.", robots: query ? { index: false, follow: true } : undefined, alternates: { canonical: query ? undefined : `/films${page > 1 ? `?page=${page}` : ""}` } };
}
export default async function FilmsPage({ searchParams }: Props) {
  const params = await parameters(searchParams); const result = await getMovies(params);
  const firstRowPosterIndex = result.data.slice(0, 2).findIndex(movie => Boolean(movie.poster));
  const href = (page: number) => `/films?${new URLSearchParams({ ...(params.query ? { query: params.query } : {}), page: String(page) })}`;
  return <PublicLayout><main id="main" className={`${styles.page} ${styles.catalogPage}`}><p className={styles.eyebrow}>FIND YOUR NEXT SCENE</p><h1>{params.query ? `‘${params.query}’ 검색 결과` : "다음 장면을 골라볼까요?"}</h1><p className={styles.intro}>영화 정보는 로그인 없이. 나의 별점과 감상은 로그인 후 기록하세요.</p>
    <form action="/films" role="search" className={styles.search}><label htmlFor="movie-query" className="sr-only">영화 검색</label><input id="movie-query" name="query" type="search" maxLength={100} defaultValue={params.query} placeholder="영화 제목 검색" /><button type="submit">검색</button></form>
    <div className={styles.grid}>
      {result.data.map((movie, index) => (
        <article className={styles.card} key={movie.id}>
          <Link href={`/movies/${movie.id}`} prefetch={false}>
            {movie.poster && <Image
              src={movie.poster}
              alt={`${movie.title} 포스터`}
              width={220}
              height={330}
              sizes={posterSizes}
              quality={65}
              loading={index === firstRowPosterIndex ? "eager" : "lazy"}
              fetchPriority={index === firstRowPosterIndex ? "high" : undefined}
            />}
            <h2>{movie.title}</h2>
          </Link>
          <p>{movie.year ?? "개봉일 미정"} · {movie.genres.join(" / ")}</p>
        </article>
      ))}
    </div>
    {!result.data.length && <p className={styles.empty}>검색 결과가 없어요. 다른 영화 제목을 입력해 보세요.</p>}
    <nav className={styles.pages} aria-label="영화 목록 페이지">{params.page > 1 && <Link href={href(params.page - 1)}>이전 페이지</Link>}<span>{params.page} / {Math.max(1, result.pagination.totalPages)}</span>{params.page < result.pagination.totalPages && <Link href={href(params.page + 1)}>다음 페이지</Link>}</nav>
  </main></PublicLayout>;
}

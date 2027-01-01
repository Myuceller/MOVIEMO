import Link from "next/link";
import { getServerI18n } from "@/lib/i18n-server";
import styles from "./public.module.css";

type Props = {
  heading: string;
  movies: { id: string; title: string }[];
};

export async function MovieLinks({ heading, movies }: Props) {
  const { t } = await getServerI18n();
  return (
    <nav className={styles.movieLinks} aria-label={heading}>
      <div>
        <h2>{heading}</h2>
        <Link href="/films" prefetch={false}>
          {t("영화 목록")} <span aria-hidden="true">↗</span>
        </Link>
      </div>
      <ul>
        {movies.map(movie => (
          <li key={movie.id}>
            <Link href={`/movies/${movie.id}`} prefetch={false}>{movie.title}</Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

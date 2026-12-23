import { MovieCredits } from "./movie-credits";
import styles from "./site-layout.module.css";

export function SiteFooter() {
  return (
    <footer className={`container ${styles.footer}`}>
      <div><strong>무비모.</strong><p>영화가 끝나도, 우리의 이야기는 계속되니까.</p></div>
      <div>
        <small>Made by guma &amp; gamja · TMDB 평점을 5점 만점으로 환산해 표시합니다.</small>
        <MovieCredits />
      </div>
    </footer>
  );
}

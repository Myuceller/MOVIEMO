import loadMovieImage from "./image-loader";

const POSTER_TIMEOUT_MS = 6000;
export type PosterWidth = 500 | 342;

function readPoster(url: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const image = new Image();
    const timeout = setTimeout(() => {
      finish(null);
      image.removeAttribute("src");
    }, POSTER_TIMEOUT_MS);

    function finish(poster: HTMLImageElement | null) {
      clearTimeout(timeout);
      image.onload = null;
      image.onerror = null;
      resolve(poster);
    }

    image.crossOrigin = "anonymous";
    image.onload = () => finish(image);
    image.onerror = () => finish(null);
    image.src = url;
  });
}

export async function loadCanvasPoster(src: string, width: PosterWidth = 500) {
  const url = loadMovieImage({ src, width });
  if (url === "/images/poster-placeholder.svg") return null;
  if (!url.startsWith("https://image.tmdb.org/")) return readPoster(url);

  // 일반 이미지 캐시에는 CORS 허용 헤더가 없을 수 있어 캔버스 요청만 구분한다.
  const poster = await readPoster(url + "?canvas=1");
  if (poster) return poster;

  const smallerUrl = loadMovieImage({ src, width: width === 500 ? 342 : 185 });
  if (smallerUrl === url) return null;
  return readPoster(smallerUrl + "?canvas=1");
}

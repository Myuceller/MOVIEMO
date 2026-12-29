import type { ImageLoaderProps } from "next/image";

const tmdbImage = /^https:\/\/image\.tmdb\.org\/t\/p\/(w500|w92)\/[\w-]+\.(?:jpe?g|png|webp)$/;
const justWatchIcon = /^https:\/\/images\.justwatch\.com\/icon\/[\w/-]+(?:\.\w+)?$/;
const localAsset = /^\/(?:images|guide|glass-figure|_next\/static\/media)\/[\w.-]+(?:\?dpl=[\w-]+)?$/;

// 웹 화면과 캔버스 내보내기 모두 같은 주소를 사용한다. 저장된 영화 정보는 w500을 유지한다.
export const thumbnailWidths = [92, 154, 185, 342];
export const posterWidth = 500;

export default function loadMovieImage({ src, width }: ImageLoaderProps): string {
  const match = tmdbImage.exec(src);
  if (match) {
    if (match[1] === "w92") return src;
    const targetWidth = thumbnailWidths.find(size => size >= width) ?? posterWidth;
    return src.replace("/w500/", `/w${targetWidth}/`);
  }
  // 커스텀 로더는 Next의 remotePatterns 검사를 거치지 않는다.
  if (localAsset.test(src) || justWatchIcon.test(src)) return src;
  return "/images/poster-placeholder.svg";
}

import assert from "node:assert/strict";
import test from "node:test";
import nextConfig from "../next.config";
import loadMovieImage from "../src/lib/image-loader";

const poster = "https://image.tmdb.org/t/p/w500/mt6uZzy7DAsncHlGGzMsyNgLR6v.jpg";

test("웹의 모든 이미지 후보는 Vercel을 거치지 않고 TMDB가 제공하는 크기를 사용한다", () => {
  const images = nextConfig.images;
  assert.equal(images?.loader, "custom");
  assert.equal(images?.loaderFile, "./src/lib/image-loader.ts");
  const widths = [...(images?.imageSizes ?? []), ...(images?.deviceSizes ?? [])];
  assert.deepEqual(widths, [92, 154, 185, 342, 500]);
  for (const width of widths) {
    const url = loadMovieImage({ src: poster, width });
    assert.equal(url, poster.replace("w500", `w${width}`));
  }
  assert.equal(loadMovieImage({ src: poster, width: 240 }), poster.replace("w500", "w342"));
  assert.equal(loadMovieImage({ src: poster, width: 1080 }), poster);
});

test("작은 로고, 로컬 포스터, JustWatch 아이콘은 원본을 그대로 쓴다", () => {
  for (const src of [
    "https://image.tmdb.org/t/p/w92/watch-logo.png",
    "https://images.justwatch.com/icon/123/s100",
    "/images/poster-placeholder.svg",
    "/images/interstellar.jpg",
  ]) {
    assert.equal(loadMovieImage({ src, width: 342 }), src);
  }
});

test("등록하지 않은 외부 이미지와 주소를 바꾸는 입력은 대체 이미지로 처리한다", () => {
  for (const src of [
    "https://image.tmdb.org.example.com/t/p/w500/image.jpg",
    "https://images.justwatch.com/other/image.jpg",
    "https://image.tmdb.org/t/p/w500/../bad.jpg",
    poster + "?redirect=other",
    "//other.example/image.jpg",
    "/\\other.example/image.jpg",
    "/_next/image?url=other",
  ]) {
    assert.equal(loadMovieImage({ src, width: 185 }), "/images/poster-placeholder.svg");
  }
});

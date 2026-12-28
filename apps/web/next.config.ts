import type { NextConfig } from "next";
import { networkInterfaces } from "node:os";

// Allow phones on the same network to load dev assets using this computer's IP.
const localAddresses = Object.values(networkInterfaces()).flatMap((addresses) =>
  (addresses ?? []).filter((address) => address.family === "IPv4" && !address.internal).map((address) => address.address),
);

const nextConfig: NextConfig = {
  allowedDevOrigins: localAddresses,
  experimental: {
    // 발견 화면의 작은 스타일 요청을 묶되 로그인·설정에 편집기 스타일까지 합치지 않는다.
    cssChunking: (process.env.MOVIEMO_WEBPACK_DEV ?? process.env.SCENELOG_WEBPACK_DEV) === "1"
      ? "strict"
      : { type: "graph", requestCost: 30_000 },
    // 작은 공통 모듈을 묶어 첫 화면의 스크립트 요청을 줄인다. 압축 전 바이트 기준이다.
    turbopackChunking: { minChunkSize: 100_000 },
  },
  images: {
    imageSizes: [32, 48, 64, 96, 128, 256, 320, 384],
    qualities: [65, 75],
    remotePatterns: [
      { protocol: "https", hostname: "image.tmdb.org", pathname: "/t/p/w500/**", search: "" },
      { protocol: "https", hostname: "image.tmdb.org", pathname: "/t/p/w92/**", search: "" },
      { protocol: "https", hostname: "images.justwatch.com", pathname: "/icon/**", search: "" },
    ],
  },
};
export default nextConfig;

import type { NextConfig } from "next";
import { HTML_LIMITED_BOT_UA_RE } from "next/dist/shared/lib/router/utils/html-bots";
import { networkInterfaces } from "node:os";
import { posterWidth, thumbnailWidths } from "./src/lib/image-loader";

// Allow phones on the same network to load dev assets using this computer's IP.
const localAddresses = Object.values(networkInterfaces()).flatMap((addresses) =>
  (addresses ?? []).filter((address) => address.family === "IPv4" && !address.internal).map((address) => address.address),
);

const nextConfig: NextConfig = {
  allowedDevOrigins: localAddresses,
  // htmlLimitedBots replaces Next's defaults, so retain them alongside Korean link scrapers.
  htmlLimitedBots: new RegExp(
    `${HTML_LIMITED_BOT_UA_RE.source}|kakaotalk-scrap|kakaostory|kakaoscrap|daumoa|naverbot`,
    "i",
  ),
  experimental: {
    // 발견 화면의 작은 스타일 요청을 묶되 로그인·설정에 편집기 스타일까지 합치지 않는다.
    cssChunking: (process.env.MOVIEMO_WEBPACK_DEV ?? process.env.SCENELOG_WEBPACK_DEV) === "1"
      ? "strict"
      : { type: "graph", requestCost: 30_000 },
    // 작은 공통 모듈을 묶어 첫 화면의 스크립트 요청을 줄인다. 압축 전 바이트 기준이다.
    turbopackChunking: { minChunkSize: 100_000 },
  },
  images: {
    loader: "custom",
    loaderFile: "./src/lib/image-loader.ts",
    imageSizes: thumbnailWidths,
    deviceSizes: [posterWidth],
  },
};
export default nextConfig;

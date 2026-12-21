import type { NextConfig } from "next";
import { networkInterfaces } from "node:os";

// Allow phones on the same network to load dev assets using this computer's IP.
const localAddresses = Object.values(networkInterfaces()).flatMap((addresses) =>
  (addresses ?? []).filter((address) => address.family === "IPv4" && !address.internal).map((address) => address.address),
);

const nextConfig: NextConfig = {
  allowedDevOrigins: localAddresses,
  // Avoid merging deferred workspace styles into the small login screen.
  experimental: { cssChunking: (process.env.MOVIEMO_WEBPACK_DEV ?? process.env.SCENELOG_WEBPACK_DEV) === "1" ? "strict" : "graph" },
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

import type { NextConfig } from "next";
import { networkInterfaces } from "node:os";

// Allow phones on the same network to load dev assets using this computer's IP.
const localAddresses = Object.values(networkInterfaces()).flatMap((addresses) =>
  (addresses ?? []).filter((address) => address.family === "IPv4" && !address.internal).map((address) => address.address),
);

// Proxy PostHog through this app's domain, following the region in NEXT_PUBLIC_POSTHOG_HOST (us or eu).
const posthogApiHost = new URL(process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com").hostname;
const posthogAssetHost = posthogApiHost.replace(".i.posthog.com", "-assets.i.posthog.com");

const nextConfig: NextConfig = {
  allowedDevOrigins: localAddresses,
  async rewrites() {
    return [
      { source: "/ingest/static/:path*", destination: `https://${posthogAssetHost}/static/:path*` },
      { source: "/ingest/array/:path*", destination: `https://${posthogAssetHost}/array/:path*` },
      { source: "/ingest/:path*", destination: `https://${posthogApiHost}/:path*` },
    ];
  },
  // Required to support PostHog trailing slash API requests.
  skipTrailingSlashRedirect: true,
  // Avoid merging deferred workspace styles into the small login screen.
  experimental: { cssChunking: process.env.SCENELOG_WEBPACK_DEV === "1" ? "strict" : "graph" },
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

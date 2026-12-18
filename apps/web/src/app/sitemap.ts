import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site-url";
export default function sitemap(): MetadataRoute.Sitemap { return ["/", "/films", "/community"].map(path => ({ url: `${siteUrl}${path === "/" ? "" : path}` })); }

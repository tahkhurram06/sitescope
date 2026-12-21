import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { originFrom } from "@/lib/site";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const origin = originFrom(await headers());
  return {
    // Reports are private-by-link and the API isn't for crawlers.
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/audit/"] }],
    sitemap: `${origin}/sitemap.xml`,
  };
}

import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { originFrom } from "@/lib/site";

/** Only the home page: reports are shared by link and kept out of search. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = originFrom(await headers());
  return [{ url: `${origin}/`, changeFrequency: "monthly", priority: 1 }];
}

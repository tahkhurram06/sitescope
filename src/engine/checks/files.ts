import type { Check, Context } from "../types";
import { make } from "./helpers";

const C = "seo" as const;

/** Some sites answer every address with their home page, even robots.txt. */
const looksLikeHtml = (body: string) => /^\s*<(!doctype|html|head|body)/i.test(body);

async function getFile(ctx: Context, path: string) {
  try {
    const result = await ctx.fetch(new URL(path, ctx.url.origin).href, { maxBytes: 500_000 });
    if (result.status !== 200 || looksLikeHtml(result.body) || !result.body.trim()) return null;
    return result;
  } catch {
    return null;
  }
}

/** The groups of rules that apply to every crawler ("User-agent: *"). */
export function wildcardRules(robots: string): string[] {
  const rules: string[] = [];
  let applies = false;
  let inAgents = false;
  for (const raw of robots.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const [key, ...rest] = line.split(":");
    const value = rest.join(":").trim();
    switch (key.trim().toLowerCase()) {
      case "user-agent":
        if (!inAgents) applies = false;
        inAgents = true;
        if (value === "*") applies = true;
        break;
      case "disallow":
      case "allow":
        inAgents = false;
        if (applies) rules.push(`${key.trim().toLowerCase()}: ${value}`);
        break;
      default:
        break;
    }
  }
  return rules;
}

const robots: Check = {
  id: "seo.robots",
  category: C,
  async run(ctx) {
    const id = "seo.robots";
    const file = await getFile(ctx, "/robots.txt");
    if (!file) {
      return [make(id, C, "low", "No robots.txt file",
        "robots.txt tells search engines what they may look at and where your sitemap is. Without it, they crawl everything and may miss your sitemap.",
        { fix: "Add a robots.txt at the root of your site. The simplest useful one is: User-agent: * / Allow: / / Sitemap: https://your-site/sitemap.xml" })];
    }
    if (wildcardRules(file.body).includes("disallow: /")) {
      return [make(id, C, "high", "robots.txt blocks the whole site from search engines",
        "The line \"Disallow: /\" tells every search engine to stay away from every page, so your site won't appear in Google. It's usually left over from development.",
        { fix: "Remove \"Disallow: /\" (or change it to only the private folders you want hidden).", details: "User-agent: *  /  Disallow: /" })];
    }
    return [make(id, C, "pass", "robots.txt is in place", "Search engines can crawl the site.")];
  },
};

const sitemap: Check = {
  id: "seo.sitemap",
  category: C,
  async run(ctx) {
    const id = "seo.sitemap";
    const robotsFile = await getFile(ctx, "/robots.txt");
    const listed = [...(robotsFile?.body.matchAll(/^\s*sitemap:\s*(\S+)/gim) ?? [])].map((m) => m[1]);
    const candidates = [...new Set([...listed, new URL("/sitemap.xml", ctx.url.origin).href])].slice(0, 3);

    for (const candidate of candidates) {
      let file;
      try {
        file = await getFile(ctx, candidate);
      } catch {
        file = null;
      }
      if (file && /<(urlset|sitemapindex)\b/i.test(file.body)) {
        return [make(id, C, "pass", "A sitemap is available", "Search engines have a list of your pages.", { details: candidate })];
      }
    }
    return [make(id, C, "low", "No sitemap found",
      "A sitemap lists every page you want in Google, which helps new and deep pages get found sooner.",
      { fix: "Generate a sitemap.xml (most frameworks and CMS plugins can) and list it in robots.txt with a Sitemap: line.", details: `Looked at: ${candidates.join(", ")}` })];
  },
};

export const fileChecks: Check[] = [robots, sitemap];

import * as cheerio from "cheerio";
import { describe, expect, it } from "vitest";
import { AuditError } from "../errors";
import type { Fetcher, FetchResult } from "../safe-fetch";
import type { Check, Context, Issue } from "../types";
import { fileChecks, wildcardRules } from "./files";
import { securityChecks } from "./security";
import { seoChecks } from "./seo";

const GOOD_HEADERS = {
  "strict-transport-security": "max-age=31536000; includeSubDomains",
  "content-security-policy": "default-src 'self'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
};

const GOOD_HTML = `<!doctype html><html lang="en"><head>
<title>A good page title about bicycles</title>
<meta name="description" content="We repair and sell bicycles in Leeds. Book a service online and collect the same day, with free safety checks on every bike.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="canonical" href="https://example.com/">
<meta property="og:title" content="Bikes"><meta property="og:description" content="Repairs"><meta property="og:image" content="https://example.com/i.png">
</head><body><h1>Bicycles</h1><img src="/a.png" alt="A red bicycle"></body></html>`;

function page(over: Partial<FetchResult> = {}): FetchResult {
  return {
    url: "https://example.com/",
    status: 200,
    headers: { ...GOOD_HEADERS },
    body: GOOD_HTML,
    truncated: false,
    redirects: [],
    ms: 5,
    ...over,
  };
}

/** A fetcher that serves canned answers by address, and refuses the rest. */
function fakeFetch(files: Record<string, Partial<FetchResult> | "fail">): Fetcher {
  return async (input) => {
    const hit = files[input];
    if (!hit || hit === "fail") throw new AuditError("unreachable", "no");
    return page({ url: input, ...hit });
  };
}

function ctx(over: Partial<FetchResult> = {}, files: Record<string, Partial<FetchResult> | "fail"> = {}): Context {
  const p = page(over);
  return { url: new URL(p.url), page: p, $: cheerio.load(p.body), fetch: fakeFetch(files) };
}

async function run(checks: Check[], id: string, c: Context): Promise<Issue[]> {
  const check = checks.find((x) => x.id === id);
  if (!check) throw new Error(`no check ${id}`);
  return check.run(c);
}

const severity = async (checks: Check[], id: string, c: Context) => (await run(checks, id, c))[0]?.severity;

describe("security checks", () => {
  it("pass on a well configured site", async () => {
    const c = ctx({}, { "http://example.com/": { url: "https://example.com/" } });
    for (const check of securityChecks) {
      const issues = await check.run(c);
      expect(issues.every((i) => i.severity === "pass"), check.id).toBe(true);
    }
  });

  it("flags a site served over http", async () => {
    expect(await severity(securityChecks, "security.https", ctx({ url: "http://example.com/" }))).toBe("high");
  });

  it("flags an http address that doesn't redirect to https", async () => {
    const c = ctx({}, { "http://example.com/": { url: "http://example.com/" } });
    expect(await severity(securityChecks, "security.https", c)).toBe("medium");
  });

  it("is happy when there's no http version at all", async () => {
    expect(await severity(securityChecks, "security.https", ctx())).toBe("pass");
  });

  it("flags missing, short and fine HSTS", async () => {
    expect(await severity(securityChecks, "security.hsts", ctx({ headers: {} }))).toBe("medium");
    expect(await severity(securityChecks, "security.hsts", ctx({ headers: { "strict-transport-security": "max-age=300" } }))).toBe("low");
    expect(await severity(securityChecks, "security.hsts", ctx())).toBe("pass");
  });

  it("skips HSTS on plain http, where it can't apply", async () => {
    expect(await run(securityChecks, "security.hsts", ctx({ url: "http://example.com/" }))).toEqual([]);
  });

  it("flags a missing or unsafe Content-Security-Policy", async () => {
    expect(await severity(securityChecks, "security.csp", ctx({ headers: {} }))).toBe("medium");
    const unsafe = { "content-security-policy": "script-src 'self' 'unsafe-inline'" };
    expect(await severity(securityChecks, "security.csp", ctx({ headers: unsafe }))).toBe("low");
    const nonce = { "content-security-policy": "script-src 'nonce-abc' 'unsafe-inline'" };
    expect(await severity(securityChecks, "security.csp", ctx({ headers: nonce }))).toBe("pass");
  });

  it("accepts frame protection from either header", async () => {
    expect(await severity(securityChecks, "security.framing", ctx({ headers: {} }))).toBe("medium");
    expect(await severity(securityChecks, "security.framing", ctx({ headers: { "x-frame-options": "DENY" } }))).toBe("pass");
  });

  it("flags missing nosniff and referrer policy", async () => {
    expect(await severity(securityChecks, "security.nosniff", ctx({ headers: {} }))).toBe("low");
    expect(await severity(securityChecks, "security.referrer-policy", ctx({ headers: {} }))).toBe("low");
  });

  it("flags software versions that leak", async () => {
    const leaky = { headers: { ...GOOD_HEADERS, "x-powered-by": "Express" } };
    expect(await severity(securityChecks, "security.disclosure", ctx(leaky))).toBe("low");
    const apache = { headers: { ...GOOD_HEADERS, server: "Apache/2.4.41" } };
    expect(await severity(securityChecks, "security.disclosure", ctx(apache))).toBe("low");
    const plain = { headers: { ...GOOD_HEADERS, server: "cloudflare" } };
    expect(await severity(securityChecks, "security.disclosure", ctx(plain))).toBe("pass");
  });
});

describe("SEO and accessibility checks", () => {
  it("pass on a well built page", async () => {
    const c = ctx();
    for (const check of seoChecks) {
      const issues = await check.run(c);
      expect(issues.every((i) => i.severity === "pass"), check.id).toBe(true);
    }
  });

  it("flags error pages", async () => {
    expect(await severity(seoChecks, "seo.status", ctx({ status: 500 }))).toBe("high");
  });

  it("flags missing, short and long titles", async () => {
    const html = (t: string) => `<html lang=en><head>${t}</head><body></body></html>`;
    expect(await severity(seoChecks, "seo.title", ctx({ body: html("") }))).toBe("high");
    expect(await severity(seoChecks, "seo.title", ctx({ body: html("<title>Hi</title>") }))).toBe("low");
    expect(await severity(seoChecks, "seo.title", ctx({ body: html(`<title>${"x".repeat(80)}</title>`) }))).toBe("low");
  });

  it("flags a missing or badly sized description", async () => {
    expect(await severity(seoChecks, "seo.description", ctx({ body: "<html></html>" }))).toBe("medium");
    const short = '<meta name="description" content="Too short">';
    expect(await severity(seoChecks, "seo.description", ctx({ body: short }))).toBe("low");
  });

  it("counts headings", async () => {
    expect(await severity(seoChecks, "seo.h1", ctx({ body: "<p>hi</p>" }))).toBe("medium");
    expect(await severity(seoChecks, "seo.h1", ctx({ body: "<h1>a</h1><h1>b</h1>" }))).toBe("low");
  });

  it("flags noindex in a meta tag or a header", async () => {
    const meta = '<meta name="robots" content="noindex, nofollow">';
    expect(await severity(seoChecks, "seo.indexable", ctx({ body: meta }))).toBe("high");
    expect(await severity(seoChecks, "seo.indexable", ctx({ headers: { "x-robots-tag": "noindex" } }))).toBe("high");
    expect(await severity(seoChecks, "seo.indexable", ctx({ body: '<meta name="robots" content="index, follow">' }))).toBe("pass");
  });

  it("flags a missing viewport, and one that blocks zooming", async () => {
    expect(await severity(seoChecks, "seo.viewport", ctx({ body: "<p></p>" }))).toBe("medium");
    const locked = '<meta name="viewport" content="width=device-width, user-scalable=no">';
    const [issue] = await run(seoChecks, "seo.viewport", ctx({ body: locked }));
    expect(issue.category).toBe("accessibility");
  });

  it("flags incomplete link previews", async () => {
    const [issue] = await run(seoChecks, "seo.social", ctx({ body: '<meta property="og:title" content="x">' }));
    expect(issue.severity).toBe("low");
    expect(issue.details).toContain("og:image");
  });

  it("flags a missing page language", async () => {
    expect(await severity(seoChecks, "a11y.lang", ctx({ body: "<html><body></body></html>" }))).toBe("medium");
  });

  it("flags images with no alt, but allows an empty one", async () => {
    const body = '<img src="a.png"><img src="b.png" alt=""><img src="c.png" alt="x">';
    const [issue] = await run(seoChecks, "a11y.image-alt", ctx({ body }));
    expect(issue.severity).toBe("low");
    expect(issue.title).toContain("1 of 3");
  });

  it("says nothing about a page with no images", async () => {
    expect(await run(seoChecks, "a11y.image-alt", ctx({ body: "<p>hi</p>" }))).toEqual([]);
  });
});

describe("robots.txt and sitemap", () => {
  const ROBOTS = "https://example.com/robots.txt";
  const SITEMAP = "https://example.com/sitemap.xml";
  const xml = '<?xml version="1.0"?><urlset xmlns="x"><url><loc>https://example.com/</loc></url></urlset>';

  it("reads the rules for all crawlers", () => {
    const text = "User-agent: Googlebot\nDisallow: /g\n\nUser-agent: *\nUser-agent: Bingbot\nDisallow: /private # note\nAllow: /";
    expect(wildcardRules(text)).toEqual(["disallow: /private", "allow: /"]);
    expect(wildcardRules("User-agent: Googlebot\nDisallow: /")).toEqual([]);
  });

  it("flags a missing robots.txt", async () => {
    expect(await severity(fileChecks, "seo.robots", ctx({}, {}))).toBe("low");
  });

  it("treats a home page served at /robots.txt as missing", async () => {
    const c = ctx({}, { [ROBOTS]: { body: "<!doctype html><html>app</html>" } });
    expect(await severity(fileChecks, "seo.robots", c)).toBe("low");
  });

  it("flags a robots.txt that blocks everything", async () => {
    const c = ctx({}, { [ROBOTS]: { body: "User-agent: *\nDisallow: /\n" } });
    expect(await severity(fileChecks, "seo.robots", c)).toBe("high");
  });

  it("is happy with a normal robots.txt", async () => {
    const c = ctx({}, { [ROBOTS]: { body: "User-agent: *\nDisallow: /admin\n" } });
    expect(await severity(fileChecks, "seo.robots", c)).toBe("pass");
  });

  it("finds a sitemap at the usual address", async () => {
    expect(await severity(fileChecks, "seo.sitemap", ctx({}, { [SITEMAP]: { body: xml } }))).toBe("pass");
  });

  it("finds a sitemap named in robots.txt", async () => {
    const other = "https://example.com/maps/all.xml";
    const c = ctx({}, { [ROBOTS]: { body: `Sitemap: ${other}\n` }, [other]: { body: xml } });
    expect(await severity(fileChecks, "seo.sitemap", c)).toBe("pass");
  });

  it("flags a missing sitemap, or one that isn't a sitemap", async () => {
    expect(await severity(fileChecks, "seo.sitemap", ctx({}, {}))).toBe("low");
    expect(await severity(fileChecks, "seo.sitemap", ctx({}, { [SITEMAP]: { body: "just some text" } }))).toBe("low");
  });
});

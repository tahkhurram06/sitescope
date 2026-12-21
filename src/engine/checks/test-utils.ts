import * as cheerio from "cheerio";
import { AuditError } from "../errors";
import type { Fetcher, FetchResult } from "../safe-fetch";
import type { Context } from "../types";

export const GOOD_HEADERS = {
  "strict-transport-security": "max-age=31536000; includeSubDomains",
  "content-security-policy": "default-src 'self'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
};

export const GOOD_HTML = `<!doctype html><html lang="en"><head>
<title>A good page title about bicycles</title>
<meta name="description" content="We repair and sell bicycles in Leeds. Book a service online and collect the same day, with free safety checks on every bike.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="canonical" href="https://example.com/">
<meta property="og:title" content="Bikes"><meta property="og:description" content="Repairs"><meta property="og:image" content="https://example.com/i.png">
</head><body><h1>Bicycles</h1><img src="/a.png" alt="A red bicycle"></body></html>`;

export function page(over: Partial<FetchResult> = {}): FetchResult {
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
export function fakeFetch(files: Record<string, Partial<FetchResult> | "fail">): Fetcher {
  return async (input) => {
    const hit = files[input];
    if (!hit || hit === "fail") throw new AuditError("unreachable", "no");
    return page({ url: input, ...hit });
  };
}

export function ctx(over: Partial<FetchResult> = {}, files: Record<string, Partial<FetchResult> | "fail"> = {}): Context {
  const p = page(over);
  return { url: new URL(p.url), page: p, $: cheerio.load(p.body), fetch: fakeFetch(files) };
}

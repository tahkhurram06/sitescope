import type { CheerioAPI } from "cheerio";
import type { Fetcher, FetchResult } from "./safe-fetch";

export type Category = "security" | "seo" | "accessibility" | "performance";
export type Severity = "high" | "medium" | "low" | "pass";

/** One finding, written for the site's owner, not for a developer. */
export interface Issue {
  /** Which check found it, e.g. "security.hsts". */
  checkId: string;
  category: Category;
  severity: Severity;
  title: string;
  /** Why it matters, in plain English. */
  explain: string;
  /** What to do about it. Left out for passes. */
  fix?: string;
  /** The exact thing we saw, for people who want proof. */
  details?: string;
}

/** What a check gets to look at. */
export interface Context {
  /** The page we ended up on, after redirects. */
  url: URL;
  page: FetchResult;
  $: CheerioAPI;
  /** For checks that need another file, like robots.txt. Same safety rules. */
  fetch: Fetcher;
}

export interface Check {
  id: string;
  category: Category;
  run(ctx: Context): Issue[] | Promise<Issue[]>;
}

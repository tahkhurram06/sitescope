import * as cheerio from "cheerio";
import { fileChecks } from "./checks/files";
import { frameworkChecks } from "./checks/frameworks";
import { securityChecks } from "./checks/security";
import { seoChecks } from "./checks/seo";
import { AuditError } from "./errors";
import type { PageSpeedResult, PageSpeedRunner } from "./pagespeed";
import { createFetcher, type Fetcher } from "./safe-fetch";
import type { Category, Check, Issue, Severity } from "./types";

export const CHECKS: Check[] = [...securityChecks, ...seoChecks, ...fileChecks, ...frameworkChecks];

export interface Scores {
  security: number;
  seo: number;
  accessibility: number;
  /** From PageSpeed, so null when the speed test couldn't run. */
  performance: number | null;
  overall: number;
}

export interface AuditReport {
  /** What the visitor typed. */
  input: string;
  /** Where we ended up. */
  url: string;
  status: number;
  redirects: string[];
  fetchedAt: string;
  durationMs: number;
  scores: Scores;
  /** Worst first. */
  issues: Issue[];
  /** Lighthouse's own numbers, or null if the speed test didn't run. */
  pagespeed: PageSpeedResult | null;
  /** Why it didn't run, in words for the visitor. */
  pagespeedError: string | null;
  /** Checks that crashed. They never take the whole audit down. */
  failedChecks: string[];
}

const PENALTY: Record<Severity, number> = { high: 25, medium: 12, low: 5, pass: 0 };
const ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2, pass: 3 };
const OWN: Exclude<Category, "performance">[] = ["security", "seo", "accessibility"];

/**
 * Each category starts at 100 and loses points per problem, except speed,
 * which is Lighthouse's own score. This is a first version: the weights get
 * tuned once there are real reports to look at.
 */
export function score(issues: Issue[], performance: number | null = null): Scores {
  const result = { performance } as Scores;
  const parts: number[] = [];
  for (const category of OWN) {
    const mine = issues.filter((i) => i.category === category);
    const lost = mine.reduce((sum, i) => sum + PENALTY[i.severity], 0);
    result[category] = Math.max(0, 100 - lost);
    // A category with nothing to check shouldn't pull the average up.
    if (mine.length) parts.push(result[category]);
  }
  if (performance !== null) parts.push(performance);
  result.overall = parts.length ? Math.round(parts.reduce((a, b) => a + b, 0) / parts.length) : 100;
  return result;
}

export async function audit(
  input: string,
  options: { fetch?: Fetcher; checks?: Check[]; pagespeed?: PageSpeedRunner } = {},
): Promise<AuditReport> {
  const started = Date.now();
  const fetch = options.fetch ?? createFetcher();
  const checks = options.checks ?? CHECKS;

  // Throws a friendly AuditError if the address is refused or unreachable.
  const page = await fetch(input);
  const ctx = { url: new URL(page.url), page, $: cheerio.load(page.body), fetch };

  const issues: Issue[] = [];
  const failedChecks: string[] = [];

  // The speed test is slow (10 to 30 seconds), so it runs alongside our checks.
  const speed = options.pagespeed
    ? options.pagespeed(page.url).then(
        (result) => ({ result, error: null as string | null }),
        (error: unknown) => ({
          result: null,
          error: error instanceof AuditError ? error.message : "The speed test failed.",
        }),
      )
    : Promise.resolve({ result: null, error: null as string | null });

  await Promise.all(
    checks.map(async (check) => {
      try {
        issues.push(...(await check.run(ctx)));
      } catch {
        failedChecks.push(check.id);
      }
    }),
  );

  const { result: pagespeed, error: pagespeedError } = await speed;
  if (pagespeed) issues.push(...pagespeed.issues);

  const order = (i: Issue) => ORDER[i.severity];
  issues.sort((a, b) => order(a) - order(b) || a.checkId.localeCompare(b.checkId));

  return {
    input,
    url: page.url,
    status: page.status,
    redirects: page.redirects,
    fetchedAt: new Date().toISOString(),
    durationMs: Date.now() - started,
    scores: score(issues, pagespeed?.scores.performance ?? null),
    issues,
    pagespeed,
    pagespeedError,
    failedChecks: failedChecks.sort(),
  };
}

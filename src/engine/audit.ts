import * as cheerio from "cheerio";
import { fileChecks } from "./checks/files";
import { securityChecks } from "./checks/security";
import { seoChecks } from "./checks/seo";
import { createFetcher, type Fetcher } from "./safe-fetch";
import type { Category, Check, Issue, Severity } from "./types";

export const CHECKS: Check[] = [...securityChecks, ...seoChecks, ...fileChecks];

export interface AuditReport {
  /** What the visitor typed. */
  input: string;
  /** Where we ended up. */
  url: string;
  status: number;
  redirects: string[];
  fetchedAt: string;
  durationMs: number;
  /** 0 to 100 per category, and overall. */
  scores: Record<Category | "overall", number>;
  /** Worst first. */
  issues: Issue[];
  /** Checks that crashed. They never take the whole audit down. */
  failedChecks: string[];
}

const PENALTY: Record<Severity, number> = { high: 25, medium: 12, low: 5, pass: 0 };
const ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2, pass: 3 };
const CATEGORIES: Category[] = ["security", "seo", "accessibility"];

/**
 * Each category starts at 100 and loses points per problem. This is a first
 * version: the weights get tuned once there are real reports to look at.
 */
export function score(issues: Issue[]): AuditReport["scores"] {
  const scores = { overall: 0 } as AuditReport["scores"];
  let total = 0;
  let counted = 0;
  for (const category of CATEGORIES) {
    const mine = issues.filter((i) => i.category === category);
    if (!mine.length) {
      scores[category] = 100;
      continue;
    }
    const lost = mine.reduce((sum, i) => sum + PENALTY[i.severity], 0);
    scores[category] = Math.max(0, 100 - lost);
    total += scores[category];
    counted += 1;
  }
  scores.overall = counted ? Math.round(total / counted) : 100;
  return scores;
}

export async function audit(
  input: string,
  options: { fetch?: Fetcher; checks?: Check[] } = {},
): Promise<AuditReport> {
  const started = Date.now();
  const fetch = options.fetch ?? createFetcher();
  const checks = options.checks ?? CHECKS;

  // Throws a friendly AuditError if the address is refused or unreachable.
  const page = await fetch(input);
  const ctx = { url: new URL(page.url), page, $: cheerio.load(page.body), fetch };

  const issues: Issue[] = [];
  const failedChecks: string[] = [];
  await Promise.all(
    checks.map(async (check) => {
      try {
        issues.push(...(await check.run(ctx)));
      } catch {
        failedChecks.push(check.id);
      }
    }),
  );

  const order = (i: Issue) => ORDER[i.severity];
  issues.sort((a, b) => order(a) - order(b) || a.checkId.localeCompare(b.checkId));

  return {
    input,
    url: page.url,
    status: page.status,
    redirects: page.redirects,
    fetchedAt: new Date().toISOString(),
    durationMs: Date.now() - started,
    scores: score(issues),
    issues,
    failedChecks: failedChecks.sort(),
  };
}

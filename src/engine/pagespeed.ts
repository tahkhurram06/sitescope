import { AuditError } from "./errors";
import type { Issue, Severity } from "./types";

/** Google's PageSpeed Insights runs Lighthouse for us, on their servers. */
const ENDPOINT = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";

export interface PageSpeedMetric {
  label: string;
  /** Display text such as "2.4 s". */
  value: string;
  /** Google's own verdict on that number. */
  rating: "good" | "needs-work" | "poor";
}

export interface PageSpeedResult {
  strategy: "mobile" | "desktop";
  /** 0 to 100, straight from Lighthouse. */
  scores: { performance: number; accessibility: number; seo: number; bestPractices: number };
  metrics: PageSpeedMetric[];
  /** Performance and accessibility findings, ready to merge into the report. */
  issues: Issue[];
}

export type PageSpeedRunner = (url: string) => Promise<PageSpeedResult>;

interface LighthouseAudit {
  id?: string;
  title?: string;
  description?: string;
  score?: number | null;
  scoreDisplayMode?: string;
  displayValue?: string;
  numericValue?: number;
  details?: { type?: string; overallSavingsMs?: number; items?: unknown[] };
}

interface PsiResponse {
  lighthouseResult?: {
    categories?: Record<string, { score?: number | null; auditRefs?: { id: string; weight: number }[] }>;
    audits?: Record<string, LighthouseAudit>;
  };
}

/** Lighthouse's descriptions contain markdown links; people want plain text. */
function plain(text: string | undefined): string {
  return (text ?? "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const pct = (score: number | null | undefined) =>
  typeof score === "number" ? Math.round(score * 100) : 0;

const METRICS: { id: string; label: string; good: number; poor: number }[] = [
  { id: "first-contentful-paint", label: "First paint", good: 1800, poor: 3000 },
  { id: "largest-contentful-paint", label: "Main content shown", good: 2500, poor: 4000 },
  { id: "total-blocking-time", label: "Time blocked", good: 200, poor: 600 },
  { id: "cumulative-layout-shift", label: "Layout jumping", good: 0.1, poor: 0.25 },
  { id: "speed-index", label: "Speed index", good: 3400, poor: 5800 },
];

function rate(value: number, good: number, poor: number): PageSpeedMetric["rating"] {
  return value <= good ? "good" : value <= poor ? "needs-work" : "poor";
}

/** Turns Google's big response into the few things a report needs. */
export function parsePageSpeed(raw: PsiResponse, strategy: "mobile" | "desktop"): PageSpeedResult {
  const lh = raw.lighthouseResult;
  if (!lh?.categories || !lh.audits) {
    throw new AuditError("bad-response", "PageSpeed sent back something we couldn't read.");
  }
  const audits = lh.audits;
  const cat = (name: string) => pct(lh.categories?.[name]?.score);

  const metrics: PageSpeedMetric[] = [];
  for (const m of METRICS) {
    const audit = audits[m.id];
    if (audit?.numericValue === undefined || !audit.displayValue) continue;
    metrics.push({
      label: m.label,
      value: audit.displayValue.replace(/\u00a0/g, " "),
      rating: rate(audit.numericValue, m.good, m.poor),
    });
  }

  const issues: Issue[] = [];

  // The slowest-to-fix first: how many milliseconds each fix would save.
  const opportunities = Object.entries(audits)
    .filter(([, a]) => a.details?.type === "opportunity" && (a.details.overallSavingsMs ?? 0) >= 100)
    .sort((a, b) => (b[1].details?.overallSavingsMs ?? 0) - (a[1].details?.overallSavingsMs ?? 0))
    .slice(0, 5);
  for (const [id, audit] of opportunities) {
    const ms = audit.details?.overallSavingsMs ?? 0;
    const severity: Severity = ms >= 1500 ? "high" : ms >= 500 ? "medium" : "low";
    issues.push({
      checkId: `performance.${id}`,
      category: "performance",
      severity,
      title: plain(audit.title),
      explain: `${plain(audit.description).split(/(?<=\.)\s/)[0]} Fixing it could save about ${(ms / 1000).toFixed(1)} seconds.`,
      fix: "Follow Google's guidance for this item; your developer or host's docs will have the exact steps.",
      details: audit.displayValue ? plain(audit.displayValue) : undefined,
    });
  }

  // Accessibility audits that outright failed, heaviest first.
  const weights = new Map((lh.categories.accessibility?.auditRefs ?? []).map((r) => [r.id, r.weight]));
  const failed = Object.entries(audits)
    .filter(([id, a]) => weights.has(id) && a.score === 0 && a.scoreDisplayMode === "binary")
    .sort((a, b) => (weights.get(b[0]) ?? 0) - (weights.get(a[0]) ?? 0))
    .slice(0, 5);
  for (const [id, audit] of failed) {
    const weight = weights.get(id) ?? 0;
    issues.push({
      checkId: `a11y.lighthouse.${id}`,
      category: "accessibility",
      severity: weight >= 7 ? "medium" : "low",
      title: plain(audit.title),
      explain: plain(audit.description).split(/(?<=\.)\s/)[0],
      fix: "Fix the elements Lighthouse lists for this item (run Chrome's Lighthouse panel on the page to see which).",
      details: audit.details?.items?.length ? `${audit.details.items.length} element(s) affected` : undefined,
    });
  }

  return {
    strategy,
    scores: {
      performance: cat("performance"),
      accessibility: cat("accessibility"),
      seo: cat("seo"),
      bestPractices: cat("best-practices"),
    },
    metrics,
    issues,
  };
}

export interface PageSpeedOptions {
  apiKey?: string;
  strategy?: "mobile" | "desktop";
  timeoutMs?: number;
  /** Swapped out in tests. */
  fetchImpl?: typeof fetch;
}

/** A runner for the real API. Without a key it's tried anyway but is heavily limited. */
export function createPageSpeedRunner(options: PageSpeedOptions = {}): PageSpeedRunner {
  const { apiKey, strategy = "mobile", timeoutMs = 60_000, fetchImpl = fetch } = options;

  return async (url) => {
    const params = new URLSearchParams({ url, strategy });
    for (const c of ["performance", "accessibility", "seo", "best-practices"]) params.append("category", c);
    if (apiKey) params.set("key", apiKey);

    let response: Response;
    try {
      response = await fetchImpl(`${ENDPOINT}?${params}`, { signal: AbortSignal.timeout(timeoutMs) });
    } catch (error) {
      const timedOut = (error as Error)?.name === "TimeoutError" || (error as Error)?.name === "AbortError";
      throw new AuditError(
        timedOut ? "timeout" : "unreachable",
        timedOut ? "The speed test took too long." : "We couldn't reach the speed test service.",
      );
    }
    if (response.status === 429) {
      throw new AuditError("unreachable", "The speed test service is busy right now. Try again in a few minutes.");
    }
    if (!response.ok) {
      // 400 usually means Google couldn't load the page itself.
      throw new AuditError("bad-response", "The speed test couldn't load that page.");
    }
    return parsePageSpeed((await response.json()) as PsiResponse, strategy);
  };
}

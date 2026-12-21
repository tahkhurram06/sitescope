import { score, type AuditReport, type Category, type Issue, type Severity } from "@/engine";

export type Tone = "good" | "ok" | "poor" | "none";

/** Green, amber or red for a score; grey when there isn't one. */
export function toneFor(value: number | null): Tone {
  if (value === null) return "none";
  return value >= 90 ? "good" : value >= 50 ? "ok" : "poor";
}

export function gradeLabel(value: number | null): string {
  if (value === null) return "Not tested";
  return value >= 90 ? "Excellent" : value >= 75 ? "Good" : value >= 50 ? "Needs work" : "Poor";
}

/** One sentence that sums the site up, for the top of the report. */
export function headline(overall: number, fixes: number): string {
  if (fixes === 0) return "Nothing to fix. This site is in great shape.";
  const things = fixes === 1 ? "1 thing" : `${fixes} things`;
  if (overall >= 90) return `In great shape, with ${things} to polish.`;
  if (overall >= 75) return `A solid site with ${things} worth fixing.`;
  if (overall >= 50) return `Works, but ${things} are holding it back.`;
  return `${things} need attention, and some are serious.`;
}

export const CATEGORY_LABEL: Record<Category, string> = {
  security: "Security",
  seo: "SEO",
  accessibility: "Accessibility",
  performance: "Speed",
};

export const CATEGORY_ORDER: Category[] = ["security", "seo", "accessibility", "performance"];

const SEVERITY_ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2, pass: 3 };

export interface RankedIssue extends Issue {
  /** About how many overall points fixing this would add. 0 when we can't tell. */
  gain: number;
}

/** The problems (never the passes), each with the points fixing it would earn. */
export function rankIssues(report: AuditReport): RankedIssue[] {
  const current = report.scores.overall;
  const perf = report.scores.performance;
  const problems = report.issues.filter((i) => i.severity !== "pass");
  return problems
    .map((issue) => {
      // Re-score without this one problem and see what changes.
      const without = report.issues.filter((i) => i !== issue);
      return { ...issue, gain: Math.max(0, score(without, perf).overall - current) };
    })
    .sort(
      (a, b) =>
        b.gain - a.gain ||
        SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
        a.checkId.localeCompare(b.checkId),
    );
}

export function topFixes(report: AuditReport, count = 3): RankedIssue[] {
  return rankIssues(report).slice(0, count);
}

export interface Group {
  category: Category;
  label: string;
  /** null when this category wasn't tested. */
  score: number | null;
  problems: RankedIssue[];
  passes: Issue[];
}

export function groupByCategory(report: AuditReport): Group[] {
  const ranked = rankIssues(report);
  return CATEGORY_ORDER.map((category) => ({
    category,
    label: CATEGORY_LABEL[category],
    score: report.scores[category],
    problems: ranked.filter((i) => i.category === category),
    passes: report.issues.filter((i) => i.category === category && i.severity === "pass"),
  }));
}

/** "example.com" from a full address, for titles and headings. */
export function displayHost(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
}

import { score, type AuditReport } from "./audit";
import type { Issue, Severity } from "./types";

/** A finished report with the given findings, for tests of things that consume reports. */
export function makeReport(findings: [checkId: string, severity: Severity][] = [], url = "https://example.com/"): AuditReport {
  const issues: Issue[] = findings.map(([checkId, severity]) => ({
    checkId,
    category: checkId.startsWith("seo.") ? "seo" : checkId.startsWith("a11y.") ? "accessibility" : "security",
    severity,
    title: `Title of ${checkId}`,
    explain: `Why ${checkId} matters`,
    ...(severity === "pass" ? {} : { fix: `Fix ${checkId}` }),
  }));
  return {
    input: url,
    url,
    status: 200,
    redirects: [],
    fetchedAt: "2026-01-01T00:00:00.000Z",
    durationMs: 100,
    scores: score(issues, null),
    issues,
    pagespeed: null,
    pagespeedError: null,
    failedChecks: [],
  };
}

import type { AuditReport } from "../engine/audit";
import type { Comparison, GateResult } from "../engine/gate";

const MARK = { high: "✗ HIGH  ", medium: "! MEDIUM", low: "· LOW   ", pass: "✓ ok    " } as const;

/** The report as plain text for a terminal. */
export function formatReport(report: AuditReport, verbose: boolean): string {
  const out: string[] = [];
  out.push(`\n${report.url}  (${report.status}, ${report.durationMs} ms)`);
  if (report.redirects.length) out.push(`redirected from ${report.redirects.join(" → ")}`);
  const s = report.scores;
  out.push(`\nScore ${s.overall}/100   security ${s.security}   seo ${s.seo}   accessibility ${s.accessibility}   speed ${s.performance ?? "n/a"}`);
  if (report.pagespeedError) out.push(`(speed test: ${report.pagespeedError})`);
  out.push("");
  for (const issue of report.issues) {
    if (issue.severity === "pass" && !verbose) continue;
    out.push(`${MARK[issue.severity]} ${issue.title}`);
    if (issue.severity !== "pass") {
      out.push(`           ${issue.explain}`);
      if (issue.fix) out.push(`           Fix: ${issue.fix}`);
      if (issue.details) out.push(`           Saw: ${issue.details}`);
    }
  }
  const passes = report.issues.filter((i) => i.severity === "pass").length;
  out.push(`\n${passes} checks passed${verbose ? "" : " (use --all to list them)"}`);
  if (report.failedChecks.length) out.push(`Could not run: ${report.failedChecks.join(", ")}`);
  return out.join("\n");
}

export function formatComparison(baselineUrl: string, c: Comparison): string {
  const sign = c.change > 0 ? `+${c.change}` : String(c.change);
  const out = [`\nCompared with ${baselineUrl}: ${c.before.overall} → ${c.after.overall} (${sign})`];
  for (const i of c.newProblems) out.push(`  new      ${i.title}`);
  for (const i of c.fixed) out.push(`  fixed    ${i.title}`);
  if (!c.newProblems.length && !c.fixed.length) out.push("  no differences in what was found");
  return out.join("\n");
}

export function formatGate(result: GateResult): string {
  if (result.passed) return "\nPassed the rules you set.";
  return `\nFAILED:\n${result.reasons.map((r) => `  - ${r}`).join("\n")}`;
}

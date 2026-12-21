import type { AuditReport } from "../engine/audit";
import type { Comparison, GateResult } from "../engine/gate";
import { md } from "./github";

const LABEL = { high: "High", medium: "Medium", low: "Low", pass: "Pass" } as const;
const TOP = 10;

/** The report as markdown for the job summary. */
export function summary(report: AuditReport, gateResult: GateResult | null, comparison: Comparison | null, baselineUrl?: string): string {
  const s = report.scores;
  const out: string[] = [];
  out.push(`## SiteScope: ${md(new URL(report.url).host)} scored ${s.overall}/100\n`);
  out.push("| Overall | Security | SEO | Accessibility | Speed |");
  out.push("|---:|---:|---:|---:|---:|");
  out.push(`| **${s.overall}** | ${s.security} | ${s.seo} | ${s.accessibility} | ${s.performance ?? "not tested"} |\n`);

  if (gateResult) {
    if (gateResult.passed) out.push("**Passed** the rules you set.\n");
    else out.push(`**Failed**\n\n${gateResult.reasons.map((r) => `- ${md(r)}`).join("\n")}\n`);
  }

  if (comparison && baselineUrl) {
    const sign = comparison.change > 0 ? `+${comparison.change}` : String(comparison.change);
    out.push(`### Compared with ${md(baselineUrl)}\n`);
    out.push(`Overall ${comparison.before.overall} to ${comparison.after.overall} (${sign}).\n`);
    if (comparison.newProblems.length) out.push(`New problems:\n\n${comparison.newProblems.map((i) => `- ${md(i.title)} (${LABEL[i.severity]})`).join("\n")}\n`);
    if (comparison.fixed.length) out.push(`Fixed:\n\n${comparison.fixed.map((i) => `- ${md(i.title)}`).join("\n")}\n`);
    if (!comparison.newProblems.length && !comparison.fixed.length) out.push("The same things were found on both.\n");
  }

  const problems = report.issues.filter((i) => i.severity !== "pass");
  const passes = report.issues.length - problems.length;
  if (!problems.length) {
    out.push(`Nothing to fix. ${passes} checks passed.\n`);
  } else {
    out.push("### Fix these first\n");
    problems.slice(0, TOP).forEach((issue, n) => {
      out.push(`${n + 1}. **${md(issue.title)}** (${LABEL[issue.severity]}). ${md(issue.explain)}${issue.fix ? ` *Fix:* ${md(issue.fix)}` : ""}`);
      if (issue.details) out.push(`   - Saw: ${md(issue.details)}`);
    });
    if (problems.length > TOP) out.push(`\n...and ${problems.length - TOP} more.`);
    out.push(`\n${passes} checks passed.\n`);
  }
  if (report.pagespeedError) out.push(`Speed test: ${md(report.pagespeedError)}\n`);
  if (report.failedChecks.length) out.push(`Could not run: ${md(report.failedChecks.join(", "))}\n`);
  return out.join("\n") + "\n";
}

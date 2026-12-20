import { audit, AuditError, createPageSpeedRunner } from "./engine";

const MARK = { high: "✗ HIGH  ", medium: "! MEDIUM", low: "· LOW   ", pass: "✓ ok    " } as const;

async function main() {
  const args = process.argv.slice(2);
  const json = args.includes("--json");
  const verbose = args.includes("--all");
  const target = args.find((a) => !a.startsWith("--"));

  if (!target) {
    console.error("Usage: npm run audit -- <website> [--all] [--json]");
    process.exit(2);
  }

  try {
    const key = process.env.PAGESPEED_API_KEY;
    const report = await audit(target, { pagespeed: key ? createPageSpeedRunner({ apiKey: key }) : undefined });
    if (json) {
      console.log(JSON.stringify(report, null, 2));
      return;
    }
    console.log(`\n${report.url}  (${report.status}, ${report.durationMs} ms)`);
    if (report.redirects.length) console.log(`redirected from ${report.redirects.join(" → ")}`);
    const s = report.scores;
    console.log(`\nScore ${s.overall}/100   security ${s.security}   seo ${s.seo}   accessibility ${s.accessibility}   speed ${s.performance ?? "n/a"}`);
    if (report.pagespeedError) console.log(`(speed test: ${report.pagespeedError})`);
    console.log();
    for (const issue of report.issues) {
      if (issue.severity === "pass" && !verbose) continue;
      console.log(`${MARK[issue.severity]} ${issue.title}`);
      if (issue.severity !== "pass") {
        console.log(`           ${issue.explain}`);
        if (issue.fix) console.log(`           Fix: ${issue.fix}`);
        if (issue.details) console.log(`           Saw: ${issue.details}`);
      }
    }
    const passes = report.issues.filter((i) => i.severity === "pass").length;
    console.log(`\n${passes} checks passed${verbose ? "" : " (use --all to list them)"}`);
    if (report.failedChecks.length) console.log(`Could not run: ${report.failedChecks.join(", ")}`);
  } catch (error) {
    if (error instanceof AuditError) {
      console.error(`\nCan't audit that: ${error.message}  [${error.code}]`);
      process.exit(1);
    }
    throw error;
  }
}

main();

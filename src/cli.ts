import { audit, AuditError, createPageSpeedRunner } from "./engine";
import { compare, gate } from "./engine/gate";
import { parseArgs, USAGE } from "./cli-support/args";
import { formatComparison, formatGate, formatReport } from "./cli-support/text";

const EXIT = { ok: 0, failed: 1, usage: 2, cannotAudit: 3 } as const;

async function main(): Promise<number> {
  const parsed = parseArgs(process.argv.slice(2));
  if ("help" in parsed) {
    console.log(USAGE);
    return EXIT.ok;
  }
  if ("error" in parsed) {
    console.error(`${parsed.error}\n\n${USAGE}`);
    return EXIT.usage;
  }
  const { target, json, all, gate: rules, compareTo } = parsed.args;

  try {
    const key = process.env.PAGESPEED_API_KEY;
    const options = { pagespeed: key ? createPageSpeedRunner({ apiKey: key }) : undefined };
    const [report, baseline] = await Promise.all([audit(target, options), compareTo ? audit(compareTo, options) : null]);

    const result = gate(report, { ...rules, baseline });
    if (json) {
      const comparison = baseline ? compare(report, baseline) : null;
      console.log(JSON.stringify({ ...report, comparison, gate: result }, null, 2));
    } else {
      console.log(formatReport(report, all));
      if (baseline) console.log(formatComparison(baseline.url, compare(report, baseline)));
      if (rules.minScore !== undefined || rules.failOn || baseline) console.log(formatGate(result));
    }
    return result.passed ? EXIT.ok : EXIT.failed;
  } catch (error) {
    if (error instanceof AuditError) {
      console.error(`\nCan't audit that: ${error.message}  [${error.code}]`);
      return EXIT.cannotAudit;
    }
    throw error;
  }
}

main().then((code) => {
  process.exitCode = code;
});

import { AuditError, type AuditReport } from "../engine";
import { compare, gate, parseGateOptions } from "../engine/gate";
import { formatReport } from "../cli-support/text";
import { annotation, input, logLine, outputLine } from "./github";
import { summary } from "./summary";

export interface ActionDeps {
  audit: (url: string) => Promise<AuditReport>;
  /** Adds text to a file, for the outputs file and the job summary. */
  append: (file: string, text: string) => void;
  /** One line to the workflow log. */
  print: (line: string) => void;
}

const MAX_ANNOTATIONS = 10;

/** Runs the action. Returns the exit code: 0 if the build may go on, 1 if it should fail. */
export async function runAction(env: Record<string, string | undefined>, deps: ActionDeps): Promise<number> {
  const say = (text: string) => deps.print(logLine(text));
  const fail = (message: string) => {
    deps.print(annotation("error", "SiteScope", message));
    return 1;
  };

  const url = input(env, "url");
  if (!url) return fail("The url input is required, for example url: https://example.com");
  const compareTo = input(env, "compare-to");
  const parsed = parseGateOptions({ minScore: input(env, "min-score"), failOn: input(env, "fail-on"), maxDrop: input(env, "max-drop") });
  if ("error" in parsed) return fail(parsed.error);
  if (input(env, "max-drop") && !compareTo) return fail("max-drop only means something with compare-to.");

  // Both audits run at once. A baseline that can't be reached warns, but doesn't stop the check.
  const baselineRun: Promise<AuditReport | Error | null> = compareTo
    ? deps.audit(compareTo).then(
        (r) => r,
        (e: unknown) => (e instanceof Error ? e : new Error("unknown")),
      )
    : Promise.resolve(null);
  let report: AuditReport;
  try {
    report = await deps.audit(url);
  } catch (error) {
    await baselineRun;
    const why = error instanceof AuditError ? error.message : "Something went wrong while auditing.";
    return fail(`Can't audit ${url}: ${why}`);
  }
  const outcome = await baselineRun;
  let baseline: AuditReport | null = null;
  if (outcome instanceof Error) {
    const why = outcome instanceof AuditError ? outcome.message : "Something went wrong while auditing.";
    deps.print(annotation("warning", "SiteScope", `Couldn't audit ${compareTo} to compare against, so the comparison was skipped: ${why}`));
  } else {
    baseline = outcome;
  }

  const rules = { ...parsed.options, baseline };
  const hasRules = parsed.options.minScore !== undefined || !!parsed.options.failOn || baseline !== null;
  const result = gate(report, rules);
  const comparison = baseline ? compare(report, baseline) : null;

  deps.print("::group::SiteScope report");
  for (const line of formatReport(report, false).split("\n")) say(line);
  deps.print("::endgroup::");

  const problems = report.issues.filter((i) => i.severity !== "pass");
  for (const issue of problems.filter((i) => i.severity !== "low").slice(0, MAX_ANNOTATIONS)) {
    deps.print(annotation("warning", `SiteScope: ${issue.title}`, `${issue.explain}${issue.fix ? ` Fix: ${issue.fix}` : ""}`));
  }
  if (hasRules) for (const reason of result.reasons) deps.print(annotation("error", "SiteScope", reason));

  const s = report.scores;
  const outputs = env.GITHUB_OUTPUT;
  if (outputs) {
    deps.append(
      outputs,
      outputLine("score", s.overall) +
        outputLine("security", s.security) +
        outputLine("seo", s.seo) +
        outputLine("accessibility", s.accessibility) +
        outputLine("speed", s.performance ?? "") +
        outputLine("problems", problems.length) +
        outputLine("passed", result.passed),
    );
  }
  const summaryFile = env.GITHUB_STEP_SUMMARY;
  if (summaryFile) deps.append(summaryFile, summary(report, hasRules ? result : null, comparison, baseline?.url));

  return result.passed ? 0 : 1;
}

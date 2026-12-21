import type { AuditReport } from "./audit";
import type { Issue } from "./types";

/**
 * Decides whether an audit is good enough, for scripts and CI. It's the same
 * rule for the command line and the GitHub Action, so "fails the build" means
 * one thing everywhere.
 */

export type FailOn = "high" | "medium" | "low";

export interface GateOptions {
  /** Fail if the overall score is below this (0 to 100). */
  minScore?: number;
  /** Fail if there's any problem at this severity or worse. */
  failOn?: FailOn;
  /** An earlier audit, usually of the live site, to compare against. */
  baseline?: AuditReport | null;
  /** With a baseline: the most points the score may fall. Default 0. */
  maxDrop?: number;
}

export interface GateResult {
  passed: boolean;
  /** Why it failed, in words for a build log. Empty when it passed. */
  reasons: string[];
}

const AT_LEAST: Record<FailOn, string[]> = {
  high: ["high"],
  medium: ["high", "medium"],
  low: ["high", "medium", "low"],
};

const problems = (issues: Issue[]) => issues.filter((i) => i.severity !== "pass");
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export interface Comparison {
  before: AuditReport["scores"];
  after: AuditReport["scores"];
  /** Overall points gained (positive) or lost (negative). */
  change: number;
  /** Problems this version has that the baseline didn't, worst first. */
  newProblems: Issue[];
  /** Problems the baseline had that this version has fixed. */
  fixed: Issue[];
}

/** How a report differs from an earlier one, by check. */
export function compare(report: AuditReport, baseline: AuditReport): Comparison {
  const now = problems(report.issues);
  const then = problems(baseline.issues);
  const nowIds = new Set(now.map((i) => i.checkId));
  const thenIds = new Set(then.map((i) => i.checkId));
  return {
    before: baseline.scores,
    after: report.scores,
    change: report.scores.overall - baseline.scores.overall,
    newProblems: now.filter((i) => !thenIds.has(i.checkId)),
    fixed: then.filter((i) => !nowIds.has(i.checkId)),
  };
}

export function gate(report: AuditReport, options: GateOptions = {}): GateResult {
  const reasons: string[] = [];
  const { minScore, failOn, baseline, maxDrop = 0 } = options;

  if (minScore !== undefined && report.scores.overall < minScore) {
    reasons.push(`The score is ${report.scores.overall}, below the minimum of ${minScore}.`);
  }

  if (failOn) {
    const bad = problems(report.issues).filter((i) => AT_LEAST[failOn].includes(i.severity));
    if (bad.length) {
      const where = failOn === "high" ? "high severity" : `${failOn} severity or worse`;
      reasons.push(`Found ${plural(bad.length, "problem")} at ${where}: ${bad.map((i) => i.title).slice(0, 3).join("; ")}${bad.length > 3 ? "; and more" : ""}.`);
    }
  }

  if (baseline) {
    const { before, after, change } = compare(report, baseline);
    if (-change > maxDrop) {
      const allowed = maxDrop === 0 ? "none allowed" : `${plural(maxDrop, "point")} allowed`;
      reasons.push(`The score fell ${plural(-change, "point")} (${before.overall} to ${after.overall}); ${allowed}.`);
    }
  }

  return { passed: reasons.length === 0, reasons };
}

/** The settings as typed (flags or workflow inputs), checked and turned into numbers. */
export interface RawGateOptions {
  minScore?: string;
  failOn?: string;
  maxDrop?: string;
}

export function parseGateOptions(raw: RawGateOptions): { options: GateOptions } | { error: string } {
  const options: GateOptions = {};
  const number = (text: string, name: string): number | string => {
    if (!/^\d{1,3}$/.test(text.trim()) || Number(text) > 100) return `${name} must be a whole number from 0 to 100, not "${text}".`;
    return Number(text);
  };

  if (raw.minScore?.trim()) {
    const n = number(raw.minScore, "min-score");
    if (typeof n === "string") return { error: n };
    options.minScore = n;
  }
  if (raw.maxDrop?.trim()) {
    const n = number(raw.maxDrop, "max-drop");
    if (typeof n === "string") return { error: n };
    options.maxDrop = n;
  }
  if (raw.failOn?.trim()) {
    const value = raw.failOn.trim().toLowerCase();
    if (value !== "high" && value !== "medium" && value !== "low") {
      return { error: `fail-on must be high, medium or low, not "${raw.failOn}".` };
    }
    options.failOn = value;
  }
  return { options };
}

import { describe, expect, it } from "vitest";
import { compare, gate } from "../engine/gate";
import { makeReport } from "../engine/test-report";
import { parseArgs } from "./args";
import { formatComparison, formatGate, formatReport } from "./text";

const args = (...argv: string[]) => parseArgs(argv);

describe("parseArgs", () => {
  it("takes a website and nothing else", () => {
    expect(args("example.com")).toEqual({ args: { target: "example.com", json: false, all: false, gate: {}, compareTo: undefined } });
  });

  it("reads flags in any order, with values after a space or an equals sign", () => {
    const result = args("--min-score", "70", "example.com", "--json", "--fail-on=medium", "--all");
    expect(result).toEqual({ args: { target: "example.com", json: true, all: true, gate: { minScore: 70, failOn: "medium" }, compareTo: undefined } });
  });

  it("reads a comparison", () => {
    expect(args("preview.example.com", "--compare-to", "example.com", "--max-drop", "3")).toEqual({
      args: { target: "preview.example.com", json: false, all: false, gate: { maxDrop: 3 }, compareTo: "example.com" },
    });
  });

  it("asks for help", () => {
    expect(args("--help")).toEqual({ help: true });
    expect(args("example.com", "--help")).toEqual({ help: true });
  });

  it.each([
    [[], /Give a website/],
    [["--json"], /Give a website/],
    [["a.com", "b.com"], /Only one website/],
    [["a.com", "--nope"], /Unknown option --nope/],
    [["a.com", "--min-score"], /--min-score needs a value/],
    [["a.com", "--min-score", "--json"], /--min-score needs a value/],
    [["a.com", "--json=yes"], /doesn't take a value/],
    [["a.com", "--min-score", "lots"], /--min-score must be a whole number/],
    [["a.com", "--fail-on", "critical"], /--fail-on must be high, medium or low/],
    [["a.com", "--max-drop", "3"], /only means something with --compare-to/],
  ])("refuses %j", (argv, message) => {
    const result = parseArgs(argv);
    expect(result).toHaveProperty("error");
    expect((result as { error: string }).error).toMatch(message);
  });
});

describe("text output", () => {
  const report = makeReport([["security.csp", "high"], ["seo.title", "pass"]]);

  it("shows the score, the problems with fixes, and hides passes unless asked", () => {
    const text = formatReport(report, false);
    expect(text).toContain("Score 88/100   security 75");
    expect(text).toContain("✗ HIGH   Title of security.csp");
    expect(text).toContain("Fix: Fix security.csp");
    expect(text).not.toContain("Title of seo.title");
    expect(text).toContain("1 checks passed (use --all to list them)");
    expect(formatReport(report, true)).toContain("✓ ok     Title of seo.title");
  });

  it("describes a comparison and a verdict", () => {
    const baseline = makeReport([["seo.title", "medium"], ["security.https", "pass"]]); // 94
    const text = formatComparison("https://example.com/", compare(report, baseline));
    expect(text).toContain("Compared with https://example.com/: 94 → 88 (-6)");
    expect(text).toContain("new      Title of security.csp");
    expect(text).toContain("fixed    Title of seo.title");
    expect(formatGate(gate(report, { minScore: 99 }))).toMatch(/FAILED:\n {2}- The score is 88/);
    expect(formatGate(gate(report))).toContain("Passed");
  });
});

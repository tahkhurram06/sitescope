import { describe, expect, it } from "vitest";
import { compare, gate, parseGateOptions } from "./gate";
import { makeReport } from "./test-report";

const GOOD = makeReport([["security.https", "pass"]]);
const MEDIUM = makeReport([["seo.title", "medium"], ["security.https", "pass"]]); // seo 88, overall 94
const HIGH = makeReport([["security.csp", "high"], ["seo.title", "medium"]]); // security 75, seo 88 -> 82 (rounded)

describe("gate", () => {
  it("passes when no rules are set", () => {
    expect(gate(HIGH)).toEqual({ passed: true, reasons: [] });
  });

  it("applies a minimum score, including a score exactly at the minimum", () => {
    expect(gate(MEDIUM, { minScore: 94 }).passed).toBe(true);
    const result = gate(MEDIUM, { minScore: 95 });
    expect(result.passed).toBe(false);
    expect(result.reasons).toEqual(["The score is 94, below the minimum of 95."]);
  });

  it("treats a minimum of 0 as a rule that can never fail, and 100 as perfection", () => {
    expect(gate(makeReport([["security.csp", "high"]]), { minScore: 0 }).passed).toBe(true);
    expect(gate(MEDIUM, { minScore: 100 }).passed).toBe(false);
    expect(gate(GOOD, { minScore: 100 }).passed).toBe(true);
  });

  it("fails on severity, counting that severity and anything worse", () => {
    expect(gate(HIGH, { failOn: "high" }).passed).toBe(false);
    expect(gate(MEDIUM, { failOn: "high" }).passed).toBe(true);
    expect(gate(MEDIUM, { failOn: "medium" }).passed).toBe(false);
    expect(gate(makeReport([["seo.canonical", "low"]]), { failOn: "medium" }).passed).toBe(true);
    expect(gate(makeReport([["seo.canonical", "low"]]), { failOn: "low" }).passed).toBe(false);
    expect(gate(GOOD, { failOn: "low" }).passed).toBe(true);
  });

  it("names the problems that tripped it, a few at a time", () => {
    const many = makeReport([["a.1", "high"], ["a.2", "high"], ["a.3", "high"], ["a.4", "high"]]);
    const [reason] = gate(many, { failOn: "high" }).reasons;
    expect(reason).toMatch(/^Found 4 problems at high severity: Title of a\.1; Title of a\.2; Title of a\.3; and more\.$/);
    expect(gate(HIGH, { failOn: "high" }).reasons[0]).toMatch(/^Found 1 problem at high severity: /);
  });

  it("reports every rule that failed, not just the first", () => {
    expect(gate(HIGH, { minScore: 99, failOn: "medium" }).reasons).toHaveLength(2);
  });

  describe("against a baseline", () => {
    it("fails when the score fell by more than is allowed", () => {
      const result = gate(HIGH, { baseline: GOOD });
      expect(result.passed).toBe(false);
      expect(result.reasons[0]).toBe("The score fell 18 points (100 to 82); none allowed.");
    });

    it("allows a fall up to the limit, and fails one point beyond it", () => {
      expect(gate(HIGH, { baseline: GOOD, maxDrop: 18 }).passed).toBe(true);
      const result = gate(HIGH, { baseline: GOOD, maxDrop: 17 });
      expect(result.passed).toBe(false);
      expect(result.reasons[0]).toContain("17 points allowed");
    });

    it("never fails for the same score or an improvement", () => {
      expect(gate(GOOD, { baseline: GOOD }).passed).toBe(true);
      expect(gate(GOOD, { baseline: HIGH }).passed).toBe(true);
    });

    it("says 'point' for one point", () => {
      const a = makeReport([["seo.canonical", "low"]]); // seo 95 -> overall 95
      expect(gate(a, { baseline: GOOD }).reasons[0]).toBe("The score fell 5 points (100 to 95); none allowed.");
      expect(gate(a, { baseline: GOOD, maxDrop: 1 }).reasons[0]).toContain("1 point allowed");
    });
  });
});

describe("compare", () => {
  it("lists what's new and what's fixed, by check, ignoring passes", () => {
    const before = makeReport([["seo.title", "medium"], ["security.csp", "high"], ["seo.h1", "pass"]]);
    const after = makeReport([["security.csp", "high"], ["seo.canonical", "low"], ["seo.title", "pass"]]);
    const c = compare(after, before);
    expect(c.newProblems.map((i) => i.checkId)).toEqual(["seo.canonical"]);
    expect(c.fixed.map((i) => i.checkId)).toEqual(["seo.title"]);
    expect(c.change).toBe(after.scores.overall - before.scores.overall);
  });

  it("counts a problem that only changed severity as neither new nor fixed", () => {
    const c = compare(makeReport([["seo.title", "high"]]), makeReport([["seo.title", "low"]]));
    expect(c.newProblems).toEqual([]);
    expect(c.fixed).toEqual([]);
    expect(c.change).toBeLessThan(0);
  });
});

describe("parseGateOptions", () => {
  it("turns text into numbers and a severity", () => {
    expect(parseGateOptions({ minScore: "70", maxDrop: " 5 ", failOn: "HIGH" })).toEqual({
      options: { minScore: 70, maxDrop: 5, failOn: "high" },
    });
  });

  it("treats blank settings as not set", () => {
    expect(parseGateOptions({ minScore: "", failOn: "  ", maxDrop: undefined })).toEqual({ options: {} });
    expect(parseGateOptions({})).toEqual({ options: {} });
  });

  it.each(["abc", "-1", "101", "7.5", "1e2", "70%", "0x10", "٧٠"])("refuses a minimum of %j", (value) => {
    const result = parseGateOptions({ minScore: value });
    expect(result).toHaveProperty("error");
    expect((result as { error: string }).error).toContain("min-score");
  });

  it("accepts the edges, 0 and 100", () => {
    expect(parseGateOptions({ minScore: "0" })).toEqual({ options: { minScore: 0 } });
    expect(parseGateOptions({ minScore: "100" })).toEqual({ options: { minScore: 100 } });
  });

  it("refuses an unknown severity", () => {
    expect(parseGateOptions({ failOn: "critical" })).toEqual({ error: 'fail-on must be high, medium or low, not "critical".' });
  });
});

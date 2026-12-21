import { describe, expect, it } from "vitest";
import { score, type AuditReport, type Issue } from "@/engine";
import { displayHost, gradeLabel, groupByCategory, headline, rankIssues, toneFor, topFixes } from "./report";

const issue = (checkId: string, category: Issue["category"], severity: Issue["severity"]): Issue => ({
  checkId,
  category,
  severity,
  title: checkId,
  explain: "e",
});

function reportOf(issues: Issue[], performance: number | null = null): AuditReport {
  return {
    input: "x",
    url: "https://example.com/",
    status: 200,
    redirects: [],
    fetchedAt: "2026-01-01T00:00:00.000Z",
    durationMs: 1,
    scores: score(issues, performance),
    issues,
    pagespeed: null,
    pagespeedError: null,
    failedChecks: [],
  };
}

describe("toneFor and gradeLabel", () => {
  it.each([
    [100, "good", "Excellent"],
    [90, "good", "Excellent"],
    [89, "ok", "Good"],
    [75, "ok", "Good"],
    [74, "ok", "Needs work"],
    [50, "ok", "Needs work"],
    [49, "poor", "Poor"],
    [0, "poor", "Poor"],
  ])("%i is %s and %s", (value, tone, label) => {
    expect(toneFor(value)).toBe(tone);
    expect(gradeLabel(value)).toBe(label);
  });

  it("treats a missing score as not tested", () => {
    expect(toneFor(null)).toBe("none");
    expect(gradeLabel(null)).toBe("Not tested");
  });
});

describe("headline", () => {
  it("fits the score and counts the fixes", () => {
    expect(headline(100, 0)).toMatch(/Nothing to fix/);
    expect(headline(95, 1)).toContain("1 thing to polish");
    expect(headline(80, 4)).toContain("4 things");
    expect(headline(60, 6)).toMatch(/holding it back/);
    expect(headline(30, 9)).toMatch(/serious/);
  });
});

describe("rankIssues", () => {
  const report = reportOf([
    issue("security.a", "security", "low"),
    issue("security.b", "security", "high"),
    issue("seo.a", "seo", "medium"),
    issue("seo.pass", "seo", "pass"),
  ]);

  it("leaves out passes", () => {
    expect(rankIssues(report).map((i) => i.checkId)).not.toContain("seo.pass");
  });

  it("puts the fix that earns the most points first", () => {
    const ranked = rankIssues(report);
    expect(ranked[0].checkId).toBe("security.b");
    expect(ranked[0].gain).toBeGreaterThan(ranked[ranked.length - 1].gain - 1);
    for (let i = 1; i < ranked.length; i++) expect(ranked[i - 1].gain).toBeGreaterThanOrEqual(ranked[i].gain);
  });

  it("works out gain by re-scoring without the problem", () => {
    const only = reportOf([issue("security.b", "security", "high"), issue("seo.pass", "seo", "pass")]);
    // security 75 and seo 100, average 88; fixing it gives 100 and 100.
    expect(only.scores.overall).toBe(88);
    expect(rankIssues(only)[0].gain).toBe(12);
  });

  it("shows no gain for speed findings, whose score comes from Lighthouse", () => {
    const withSpeed = reportOf([issue("performance.x", "performance", "high"), issue("seo.pass", "seo", "pass")], 40);
    expect(rankIssues(withSpeed)[0].gain).toBe(0);
  });

  it("returns only as many top fixes as asked", () => {
    expect(topFixes(report, 2)).toHaveLength(2);
    expect(topFixes(report)).toHaveLength(3);
    expect(topFixes(reportOf([issue("seo.pass", "seo", "pass")]))).toEqual([]);
  });
});

describe("groupByCategory", () => {
  it("splits problems from passes, in a fixed order", () => {
    const groups = groupByCategory(
      reportOf([issue("a", "seo", "low"), issue("b", "seo", "pass"), issue("c", "security", "pass")]),
    );
    expect(groups.map((g) => g.category)).toEqual(["security", "seo", "accessibility", "performance"]);
    const seo = groups.find((g) => g.category === "seo")!;
    expect(seo.problems.map((i) => i.checkId)).toEqual(["a"]);
    expect(seo.passes.map((i) => i.checkId)).toEqual(["b"]);
    expect(groups.find((g) => g.category === "performance")!.score).toBeNull();
  });
});

describe("displayHost", () => {
  it("drops the scheme, path and www", () => {
    expect(displayHost("https://www.example.com/pricing?x=1")).toBe("example.com");
    expect(displayHost("http://sub.example.com:8080/")).toBe("sub.example.com:8080");
    expect(displayHost("nonsense")).toBe("nonsense");
  });
});

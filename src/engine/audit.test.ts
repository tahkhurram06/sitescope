import { describe, expect, it } from "vitest";
import { audit, score } from "./audit";
import { AuditError } from "./errors";
import type { Fetcher, FetchResult } from "./safe-fetch";
import type { Check, Issue } from "./types";

const make = (category: Issue["category"], severity: Issue["severity"]): Issue => ({
  checkId: `${category}.${severity}`,
  category,
  severity,
  title: "t",
  explain: "e",
});

const page = (over: Partial<FetchResult> = {}): FetchResult => ({
  url: "https://example.com/",
  status: 200,
  headers: {},
  body: "<html><head><title>Hello</title></head></html>",
  truncated: false,
  redirects: [],
  ms: 1,
  ...over,
});

describe("score", () => {
  it("is 100 when nothing is wrong", () => {
    expect(score([make("seo", "pass")]).overall).toBe(100);
    expect(score([]).overall).toBe(100);
  });

  it("takes points off by severity", () => {
    const s = score([make("security", "high"), make("security", "medium"), make("security", "low")]);
    expect(s.security).toBe(100 - 25 - 12 - 5);
  });

  it("never goes below zero", () => {
    const many = Array.from({ length: 10 }, () => make("seo", "high"));
    expect(score(many).seo).toBe(0);
  });

  it("averages the categories that have findings", () => {
    const s = score([make("security", "high"), make("seo", "pass")]);
    expect(s.security).toBe(75);
    expect(s.seo).toBe(100);
    expect(s.accessibility).toBe(100);
    expect(s.overall).toBe(88);
  });
});

describe("audit", () => {
  const ok: Fetcher = async () => page();

  it("runs the checks and sorts the worst first", async () => {
    const checks: Check[] = [
      { id: "a", category: "seo", run: () => [make("seo", "pass")] },
      { id: "b", category: "seo", run: () => [make("seo", "high")] },
      { id: "c", category: "security", run: async () => [make("security", "low")] },
    ];
    const report = await audit("example.com", { fetch: ok, checks });
    expect(report.issues.map((i) => i.severity)).toEqual(["high", "low", "pass"]);
    expect(report.url).toBe("https://example.com/");
    expect(report.status).toBe(200);
  });

  it("survives a check that crashes, and says which", async () => {
    const checks: Check[] = [
      { id: "broken", category: "seo", run: () => { throw new Error("boom"); } },
      { id: "fine", category: "seo", run: () => [make("seo", "pass")] },
    ];
    const report = await audit("example.com", { fetch: ok, checks });
    expect(report.failedChecks).toEqual(["broken"]);
    expect(report.issues).toHaveLength(1);
  });

  it("passes on a refusal from the fetcher", async () => {
    const refuse: Fetcher = async () => {
      throw new AuditError("blocked", "no");
    };
    await expect(audit("http://127.0.0.1", { fetch: refuse })).rejects.toMatchObject({ code: "blocked" });
  });

  it("runs the real checks on a bare page without crashing", async () => {
    const report = await audit("example.com", { fetch: async (u) => (u.endsWith("example.com") ? page() : Promise.reject(new AuditError("unreachable", "x"))) });
    expect(report.failedChecks).toEqual([]);
    expect(report.scores.overall).toBeLessThan(100);
    expect(report.issues.some((i) => i.checkId === "seo.description")).toBe(true);
  });
});

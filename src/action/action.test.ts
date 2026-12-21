import { describe, expect, it } from "vitest";
import { AuditError, type AuditReport } from "../engine";
import { makeReport } from "../engine/test-report";
import { annotation, escapeData, escapeProperty, input, logLine, md, outputLine } from "./github";
import { runAction, type ActionDeps } from "./run";
import { summary } from "./summary";

describe("github helpers", () => {
  it("escapes what a workflow command can't hold", () => {
    expect(escapeData("100%\r\nnext")).toBe("100%25%0D%0Anext");
    expect(escapeProperty("a:b,c")).toBe("a%3Ab%2Cc");
  });

  it("can't be made to start a second command from inside an annotation", () => {
    const line = annotation("warning", "Bad: title, with\nbreak", "text\n::error::injected\r\n::set-output name=x::y");
    expect(line.split("\n")).toHaveLength(1);
    expect(line.startsWith("::warning title=Bad%3A title%2C with%0Abreak::")).toBe(true);
    expect(line).not.toMatch(/\n/);
  });

  it("defuses a printed line that starts with ::", () => {
    expect(logLine("::error::boom")).toBe(": :error::boom");
    expect(logLine("   ::stop-commands::x")).toBe("   : :stop-commands::x");
    expect(logLine("line one\nline two")).toBe("line one line two");
    expect(logLine("fine :: here")).toBe("fine :: here");
  });

  it("reads inputs the way GitHub names them", () => {
    expect(input({ "INPUT_MIN-SCORE": " 70 " }, "min-score")).toBe("70");
    expect(input({ INPUT_URL: "x" }, "url")).toBe("x");
    expect(input({}, "url")).toBe("");
  });

  it("writes outputs one per line and refuses values that would break the file", () => {
    expect(outputLine("score", 66)).toBe("score=66\n");
    expect(outputLine("passed", true)).toBe("passed=true\n");
    expect(() => outputLine("x", "a\nb=c")).toThrow();
    expect(() => outputLine("x=y", "1")).toThrow();
  });

  it("defuses markdown and HTML from a page", () => {
    const out = md("[click](javascript:alert(1)) <img src=x onerror=alert(1)> | **bold** `code`\n# heading");
    expect(out).not.toMatch(/<img/);
    expect(out).not.toMatch(/(^|[^\\])\[/);
    expect(out).not.toMatch(/(^|[^\\])\|/);
    expect(out).not.toMatch(/(^|[^\\])`/);
    expect(out).not.toMatch(/\n/);
  });
});

// --- running the action ---------------------------------------------------------

const GOOD = makeReport([["security.https", "pass"]], "https://example.com/");
const BAD = makeReport([["security.csp", "high"], ["seo.title", "medium"], ["seo.canonical", "low"]], "https://example.com/");

function harness(audits: Record<string, AuditReport | Error>) {
  const printed: string[] = [];
  const files: Record<string, string> = {};
  const asked: string[] = [];
  const deps: ActionDeps = {
    audit: async (url) => {
      asked.push(url);
      const hit = audits[url];
      if (!hit) throw new AuditError("unreachable", "We couldn't reach that website.");
      if (hit instanceof Error) throw hit;
      return hit;
    },
    append: (file, text) => {
      files[file] = (files[file] ?? "") + text;
    },
    print: (line) => void printed.push(line),
  };
  const run = (env: Record<string, string>) =>
    runAction({ GITHUB_OUTPUT: "out.txt", GITHUB_STEP_SUMMARY: "sum.md", ...env }, deps);
  return { run, printed, files, asked };
}

const outputs = (text: string) => Object.fromEntries(text.trim().split("\n").map((l) => l.split("=")));

describe("runAction", () => {
  it("passes with no rules, writes outputs and a summary", async () => {
    const h = harness({ "https://example.com": BAD });
    expect(await h.run({ INPUT_URL: "https://example.com" })).toBe(0);
    expect(outputs(h.files["out.txt"])).toEqual({
      score: String(BAD.scores.overall), security: "75", seo: "83", accessibility: "100", speed: "", problems: "3", passed: "true",
    });
    expect(h.files["sum.md"]).toContain("## SiteScope: example.com scored");
    expect(h.files["sum.md"]).not.toContain("the rules you set"); // no rules were set
  });

  it("fails below the minimum score, as an error annotation and in the summary", async () => {
    const h = harness({ "https://example.com": BAD });
    expect(await h.run({ INPUT_URL: "https://example.com", "INPUT_MIN-SCORE": "99" })).toBe(1);
    expect(h.printed.some((l) => l.startsWith("::error title=SiteScope::The score is"))).toBe(true);
    expect(outputs(h.files["out.txt"]).passed).toBe("false");
    expect(h.files["sum.md"]).toContain("**Failed**");
  });

  it("passes at or above the minimum", async () => {
    const h = harness({ "https://example.com": BAD });
    expect(await h.run({ INPUT_URL: "https://example.com", "INPUT_MIN-SCORE": String(BAD.scores.overall) })).toBe(0);
    expect(h.files["sum.md"]).toContain("**Passed**");
  });

  it("fails on severity", async () => {
    const h = harness({ "https://example.com": BAD });
    expect(await h.run({ INPUT_URL: "https://example.com", "INPUT_FAIL-ON": "high" })).toBe(1);
    const ok = harness({ "https://example.com": makeReport([["seo.title", "medium"]]) });
    expect(await ok.run({ INPUT_URL: "https://example.com", "INPUT_FAIL-ON": "high" })).toBe(0);
  });

  it("compares the preview with production and fails when the score fell", async () => {
    const h = harness({ "https://preview.example.com": BAD, "https://example.com": GOOD });
    expect(await h.run({ INPUT_URL: "https://preview.example.com", "INPUT_COMPARE-TO": "https://example.com" })).toBe(1);
    expect(h.asked.sort()).toEqual(["https://example.com", "https://preview.example.com"]);
    expect(h.printed.join("\n")).toMatch(/::error title=SiteScope::The score fell \d+ points/);
    expect(h.files["sum.md"]).toContain("### Compared with https://example.com/");
    expect(h.files["sum.md"]).toContain("New problems:");
  });

  it("allows a fall up to max-drop, and lets an improvement through", async () => {
    const fall = BAD.scores.overall < 100 ? 100 - BAD.scores.overall : 0;
    const a = harness({ "https://p.example.com": BAD, "https://example.com": GOOD });
    expect(await a.run({ INPUT_URL: "https://p.example.com", "INPUT_COMPARE-TO": "https://example.com", "INPUT_MAX-DROP": String(fall) })).toBe(0);
    const b = harness({ "https://p.example.com": GOOD, "https://example.com": BAD });
    expect(await b.run({ INPUT_URL: "https://p.example.com", "INPUT_COMPARE-TO": "https://example.com" })).toBe(0);
  });

  it("warns and carries on when the baseline can't be reached", async () => {
    const h = harness({ "https://example.com": GOOD });
    expect(await h.run({ INPUT_URL: "https://example.com", "INPUT_COMPARE-TO": "https://down.example.com", "INPUT_MIN-SCORE": "50" })).toBe(0);
    expect(h.printed.some((l) => l.startsWith("::warning title=SiteScope::Couldn't audit https://down.example.com"))).toBe(true);
  });

  it("fails clearly when the site can't be audited, even if a comparison was asked for", async () => {
    const h = harness({ "https://example.com": GOOD, "https://internal.example.com": new AuditError("blocked", "That address points to a private or internal network.") });
    expect(await h.run({ INPUT_URL: "https://internal.example.com", "INPUT_COMPARE-TO": "https://example.com" })).toBe(1);
    expect(h.printed.at(-1)).toContain("Can't audit https://internal.example.com: That address points to a private or internal network.");
  });

  it("doesn't leak an unexpected error's message", async () => {
    const h = harness({ "https://example.com": new Error("connect ECONNRESET key=SECRET123") });
    expect(await h.run({ INPUT_URL: "https://example.com" })).toBe(1);
    expect(h.printed.join("\n")).not.toContain("SECRET123");
  });

  it.each([
    [{}, /url input is required/],
    [{ INPUT_URL: "x", "INPUT_MIN-SCORE": "high" }, /min-score must be a whole number/],
    [{ INPUT_URL: "x", "INPUT_FAIL-ON": "bad" }, /fail-on must be/],
    [{ INPUT_URL: "x", "INPUT_MAX-DROP": "3" }, /max-drop only means something with compare-to/],
  ])("refuses bad inputs %j before auditing anything", async (env, message) => {
    const h = harness({});
    expect(await h.run(env as Record<string, string>)).toBe(1);
    expect(h.printed.join("\n")).toMatch(message);
    expect(h.asked).toEqual([]);
  });

  it("annotates the worst problems, skipping low ones, and never more than ten", async () => {
    const many = makeReport([...Array.from({ length: 14 }, (_, i): [string, "medium"] => [`a.m${i}`, "medium"]), ["a.low", "low"]]);
    const h = harness({ "https://example.com": many });
    await h.run({ INPUT_URL: "https://example.com" });
    const warnings = h.printed.filter((l) => l.startsWith("::warning"));
    expect(warnings).toHaveLength(10);
    expect(warnings.join("")).not.toContain("a.low");
  });

  it("can't be made to run workflow commands by what a website says", async () => {
    const hostile = makeReport([["seo.title", "medium"]]);
    hostile.issues[0].title = "Nice\n::error::pwned";
    hostile.issues[0].details = "\n::set-output name=x::y\n::stop-commands::abc";
    hostile.url = "https://example.com/";
    const h = harness({ "https://example.com": hostile });
    await h.run({ INPUT_URL: "https://example.com" });
    for (const line of h.printed) {
      expect(line).not.toMatch(/\n/);
      // Every line that begins with :: must be one of ours.
      if (line.startsWith("::")) expect(line).toMatch(/^::(group|endgroup|warning title=|error title=)/);
      expect(line).not.toMatch(/^::(set-output|stop-commands)/);
    }
    expect(h.printed.filter((l) => l.startsWith("::error"))).toEqual([]);
  });

  it("puts a website's text in the summary safely", async () => {
    const hostile = makeReport([["seo.title", "medium"]]);
    hostile.issues[0].details = '<img src=x onerror=alert(1)> [x](javascript:alert(1)) | `a`';
    const text = summary(hostile, null, null);
    expect(text).not.toContain("<img");
    expect(text).toContain("Saw:");
  });

  it("writes nothing to files when GitHub didn't provide them", async () => {
    const h = harness({ "https://example.com": GOOD });
    const printed: string[] = [];
    expect(await runAction({ INPUT_URL: "https://example.com" }, { audit: async () => GOOD, append: () => { throw new Error("no"); }, print: (l) => void printed.push(l) })).toBe(0);
    expect(h.files).toEqual({});
  });
});

import { describe, expect, it } from "vitest";
import { audit } from "./audit";
import { AuditError } from "./errors";
import { createPageSpeedRunner, parsePageSpeed } from "./pagespeed";
import type { FetchResult } from "./safe-fetch";

/** The parts of a real PageSpeed answer that we read, trimmed to a few audits. */
const SAMPLE = {
  lighthouseResult: {
    categories: {
      performance: { score: 0.62 },
      accessibility: {
        score: 0.8,
        auditRefs: [
          { id: "color-contrast", weight: 7 },
          { id: "image-alt", weight: 10 },
          { id: "label", weight: 7 },
          { id: "meta-viewport", weight: 10 },
        ],
      },
      seo: { score: 0.9 },
      "best-practices": { score: 0.75 },
    },
    audits: {
      "first-contentful-paint": { numericValue: 1500, displayValue: "1.5\u00a0s" },
      "largest-contentful-paint": { numericValue: 4800, displayValue: "4.8\u00a0s" },
      "total-blocking-time": { numericValue: 350, displayValue: "350\u00a0ms" },
      "cumulative-layout-shift": { numericValue: 0.02, displayValue: "0.02" },
      "speed-index": { numericValue: 3000, displayValue: "3.0\u00a0s" },
      "unused-javascript": {
        title: "Reduce unused JavaScript",
        description: "Reduce unused JavaScript and defer loading scripts until they are required to decrease bytes consumed by network activity. [Learn how to reduce unused JavaScript](https://web.dev/unused-javascript/).",
        score: 0.3,
        displayValue: "Potential savings of 410 KiB",
        details: { type: "opportunity", overallSavingsMs: 1800 },
      },
      "uses-optimized-images": {
        title: "Efficiently encode images",
        description: "Optimized images load faster. [Learn more](https://web.dev/x).",
        score: 0.5,
        details: { type: "opportunity", overallSavingsMs: 600 },
      },
      "render-blocking-resources": {
        title: "Eliminate render-blocking resources",
        description: "Resources are blocking the first paint of your page.",
        score: 0.9,
        details: { type: "opportunity", overallSavingsMs: 40 },
      },
      "image-alt": {
        title: "Image elements do not have `[alt]` attributes",
        description: "Informative elements should aim for short, descriptive alternative text. [Learn more](https://dequeuniversity.com/x).",
        score: 0,
        scoreDisplayMode: "binary",
        details: { items: [{}, {}, {}] },
      },
      "color-contrast": {
        title: "Background and foreground colors do not have a sufficient contrast ratio.",
        description: "Low-contrast text is difficult or impossible for many users to read.",
        score: 0,
        scoreDisplayMode: "binary",
        details: { items: [{}] },
      },
      label: { title: "Form elements have labels", description: "Labels ensure forms work.", score: 1, scoreDisplayMode: "binary" },
      "meta-viewport": { title: "ok", description: "ok", score: null, scoreDisplayMode: "notApplicable" },
    },
  },
};

describe("parsePageSpeed", () => {
  const result = parsePageSpeed(SAMPLE, "mobile");

  it("reads the four scores as whole numbers", () => {
    expect(result.scores).toEqual({ performance: 62, accessibility: 80, seo: 90, bestPractices: 75 });
  });

  it("reads the main speed numbers and rates them", () => {
    const byLabel = Object.fromEntries(result.metrics.map((m) => [m.label, m]));
    expect(byLabel["First paint"]).toEqual({ label: "First paint", value: "1.5 s", rating: "good" });
    expect(byLabel["Main content shown"].rating).toBe("poor");
    expect(byLabel["Time blocked"].rating).toBe("needs-work");
    expect(byLabel["Layout jumping"].rating).toBe("good");
  });

  it("lists the biggest speed fixes first, in plain text, skipping tiny ones", () => {
    const perf = result.issues.filter((i) => i.category === "performance");
    expect(perf.map((i) => i.title)).toEqual(["Reduce unused JavaScript", "Efficiently encode images"]);
    expect(perf[0].severity).toBe("high");
    expect(perf[1].severity).toBe("medium");
    expect(perf[0].explain).not.toContain("](");
    expect(perf[0].explain).toContain("1.8 seconds");
  });

  it("lists failed accessibility audits, heaviest first", () => {
    const a11y = result.issues.filter((i) => i.category === "accessibility");
    expect(a11y.map((i) => i.checkId)).toEqual(["a11y.lighthouse.image-alt", "a11y.lighthouse.color-contrast"]);
    expect(a11y[0].severity).toBe("medium");
    expect(a11y[0].title).not.toContain("`");
    expect(a11y[0].details).toBe("3 element(s) affected");
  });

  it("refuses an answer that isn't a Lighthouse result", () => {
    expect(() => parsePageSpeed({}, "mobile")).toThrow(AuditError);
  });
});

describe("createPageSpeedRunner", () => {
  const reply = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;

  it("asks Google for the page, with the key", async () => {
    let asked = "";
    const runner = createPageSpeedRunner({
      apiKey: "test-key",
      fetchImpl: (async (url: string) => {
        asked = url;
        return new Response(JSON.stringify(SAMPLE));
      }) as unknown as typeof fetch,
    });
    const result = await runner("https://example.com/");
    expect(result.scores.performance).toBe(62);
    const query = new URL(asked).searchParams;
    expect(query.get("url")).toBe("https://example.com/");
    expect(query.get("key")).toBe("test-key");
    expect(query.get("strategy")).toBe("mobile");
    expect(query.getAll("category")).toHaveLength(4);
  });

  it("explains a busy service", async () => {
    const runner = createPageSpeedRunner({ fetchImpl: reply(429, {}) });
    await expect(runner("https://example.com/")).rejects.toThrow(/busy/);
  });

  it("explains a page Google couldn't load", async () => {
    const runner = createPageSpeedRunner({ fetchImpl: reply(400, {}) });
    await expect(runner("https://example.com/")).rejects.toThrow(/couldn't load/);
  });

  it("explains a network failure", async () => {
    const runner = createPageSpeedRunner({ fetchImpl: (async () => { throw new TypeError("fetch failed"); }) as typeof fetch });
    await expect(runner("https://example.com/")).rejects.toMatchObject({ code: "unreachable" });
  });
});

describe("audit with a speed test", () => {
  const page: FetchResult = {
    url: "https://example.com/",
    status: 200,
    headers: {},
    body: "<html lang=en><head><title>Hello there friend</title></head></html>",
    truncated: false,
    redirects: [],
    ms: 1,
  };
  const fetch = async (u: string) => {
    if (u.endsWith("example.com")) return page;
    throw new AuditError("unreachable", "x");
  };

  it("adds the speed score and findings", async () => {
    const report = await audit("example.com", { fetch, pagespeed: async () => parsePageSpeed(SAMPLE, "mobile") });
    expect(report.scores.performance).toBe(62);
    expect(report.pagespeed?.scores.bestPractices).toBe(75);
    expect(report.pagespeedError).toBeNull();
    expect(report.issues.some((i) => i.category === "performance")).toBe(true);
  });

  it("still finishes when the speed test fails, and says why", async () => {
    const report = await audit("example.com", {
      fetch,
      pagespeed: async () => {
        throw new AuditError("unreachable", "The speed test service is busy right now.");
      },
    });
    expect(report.scores.performance).toBeNull();
    expect(report.pagespeed).toBeNull();
    expect(report.pagespeedError).toMatch(/busy/);
    expect(report.issues.length).toBeGreaterThan(0);
  });

  it("works without a speed test at all", async () => {
    const report = await audit("example.com", { fetch });
    expect(report.scores.performance).toBeNull();
    expect(report.pagespeedError).toBeNull();
  });
});

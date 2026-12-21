import * as cheerio from "cheerio";
import { describe, expect, it } from "vitest";
import type { AuditRecord } from "@/db";
import { badgeFor, badgeSvg } from "./badge";
import { embedSnippets, shareLinks } from "./share";
import { originFrom } from "./site";

const record = (over: Partial<AuditRecord>): AuditRecord => ({
  id: "abcdefghijkl",
  url: "https://example.com/",
  host: "example.com",
  status: "done",
  scores: { security: 90, seo: 90, accessibility: 90, performance: null, overall: 82 },
  report: null,
  error: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  finishedAt: "2026-01-01T00:00:10.000Z",
  ...over,
});

describe("badgeSvg", () => {
  it("makes a valid, self-contained SVG with the label and value", () => {
    const svg = badgeSvg({ label: "SiteScope", value: "82/100", tone: "ok" });
    expect(svg.startsWith("<svg ")).toBe(true);
    expect(svg.endsWith("</svg>")).toBe(true);
    expect(svg).toContain("SiteScope");
    expect(svg).toContain("82/100");
    expect(svg).toContain('aria-label="SiteScope: 82/100"');
    expect(svg).not.toContain("<script");
    expect(svg).not.toContain("http://www.w3.org/2000/svg\" xmlns:xlink");
  });

  it("colours the value by tone", () => {
    expect(badgeSvg({ label: "a", value: "b", tone: "good" })).toContain("#34d399");
    expect(badgeSvg({ label: "a", value: "b", tone: "ok" })).toContain("#fbbf24");
    expect(badgeSvg({ label: "a", value: "b", tone: "poor" })).toContain("#f87171");
    expect(badgeSvg({ label: "a", value: "b", tone: "none" })).toContain("#8b9cb1");
  });

  it("escapes anything that could break out of the markup", () => {
    const svg = badgeSvg({ label: `<script>alert(1)</script>`, value: `" onload="x" &`, tone: "none" });
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&lt;script&gt;");
    expect(svg).toContain("&amp;");
    // Read it back as an XML document: nothing we didn't write may be an element or attribute.
    const $ = cheerio.load(svg, { xml: true });
    expect($("script").length).toBe(0);
    for (const el of $("*").toArray()) {
      for (const name of Object.keys((el as { attribs: Record<string, string> }).attribs)) {
        expect(name.startsWith("on"), `${el.type} has attribute ${name}`).toBe(false);
      }
    }
    // The hostile text survives only as text, in both places it is shown.
    expect($("text").first().text()).toBe("<script>alert(1)</script>");
    expect($("text").last().text()).toBe('" onload="x" &');
  });

  it("is wider for longer text", () => {
    const width = (s: string) => Number(/width="(\d+)"/.exec(badgeSvg({ label: "SiteScope", value: s, tone: "good" }))![1]);
    expect(width("100/100")).toBeGreaterThan(width("9"));
  });
});

describe("badgeFor", () => {
  it("shows the overall score of a finished audit, coloured by how good it is", () => {
    expect(badgeFor(record({}))).toEqual({ label: "SiteScope", value: "82/100", tone: "ok" });
    expect(badgeFor(record({ scores: { security: 1, seo: 1, accessibility: 1, performance: null, overall: 95 } })).tone).toBe("good");
    expect(badgeFor(record({ scores: { security: 1, seo: 1, accessibility: 1, performance: null, overall: 20 } })).tone).toBe("poor");
  });

  it("is plain grey for audits that aren't finished, failed, or missing", () => {
    expect(badgeFor(record({ status: "running", scores: null })).value).toBe("checking");
    expect(badgeFor(record({ status: "queued", scores: null })).value).toBe("checking");
    expect(badgeFor(record({ status: "failed", scores: null })).value).toBe("unavailable");
    expect(badgeFor(null).value).toBe("not found");
    for (const b of [badgeFor(null), badgeFor(record({ status: "failed", scores: null }))]) expect(b.tone).toBe("none");
  });
});

describe("shareLinks", () => {
  const links = shareLinks({ url: "https://s.example/audit/abc?x=1&y=2", host: "example.com", score: 82 });

  it("says what was scored", () => {
    expect(links.text).toBe("example.com scored 82/100 on SiteScope");
  });

  it("encodes the report address so it survives inside another link", () => {
    expect(links.x).toContain(encodeURIComponent("https://s.example/audit/abc?x=1&y=2"));
    expect(links.x.startsWith("https://twitter.com/intent/tweet?")).toBe(true);
    expect(links.linkedin).toBe(
      `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent("https://s.example/audit/abc?x=1&y=2")}`,
    );
    expect(links.whatsapp.startsWith("https://wa.me/?text=")).toBe(true);
    expect(links.email.startsWith("mailto:?subject=")).toBe(true);
  });
});

describe("embedSnippets", () => {
  it("builds html and markdown that point at the badge and the report", () => {
    const s = embedSnippets("https://s.example", "abcdefghijkl", 82);
    expect(s.html).toBe(
      '<a href="https://s.example/audit/abcdefghijkl"><img src="https://s.example/api/badge/abcdefghijkl" alt="SiteScope score 82/100" height="20"></a>',
    );
    expect(s.markdown).toBe(
      "[![SiteScope score 82/100](https://s.example/api/badge/abcdefghijkl)](https://s.example/audit/abcdefghijkl)",
    );
  });
});

describe("originFrom", () => {
  const h = (map: Record<string, string>) => ({ get: (n: string) => map[n.toLowerCase()] ?? null });

  it("prefers SITE_URL, and keeps only its origin", () => {
    expect(originFrom(h({ host: "evil.test" }), "https://sitescope.app/some/path")).toBe("https://sitescope.app");
  });

  it("ignores a SITE_URL that isn't a web address", () => {
    expect(originFrom(h({ host: "app.example.com" }), "javascript:alert(1)")).toBe("https://app.example.com");
    expect(originFrom(h({ host: "app.example.com" }), "not a url")).toBe("https://app.example.com");
  });

  it("uses the request's host, http only for local addresses", () => {
    expect(originFrom(h({ host: "localhost:3400" }), undefined)).toBe("http://localhost:3400");
    expect(originFrom(h({ host: "app.example.com" }), undefined)).toBe("https://app.example.com");
    expect(originFrom(h({ host: "app.example.com", "x-forwarded-proto": "http" }), undefined)).toBe("http://app.example.com");
    expect(originFrom(h({ "x-forwarded-host": "public.example.com", host: "internal:3000" }), undefined)).toBe("https://public.example.com");
  });

  it("falls back safely when the Host header is odd or hostile", () => {
    for (const host of ["", "a b", "evil.com/path", "evil.com@x", 'x"><script>', "-bad.com", "a.com:99999999"]) {
      expect(originFrom(h({ host }), undefined), host).toBe("http://localhost:3000");
    }
  });
});

describe("hostText (share image)", () => {
  it("keeps short names big, shrinks long ones, and cuts very long ones", async () => {
    const { hostText } = await import("./share-image");
    expect(hostText("github.com").size).toBe(88);
    expect(hostText("taha-khurram.vercel.app").size).toBeLessThan(60);
    expect(hostText("a".repeat(30)).size).toBeGreaterThanOrEqual(36);
    const long = hostText("a".repeat(80));
    expect(long.text.length).toBe(30);
    expect(long.text.endsWith("…")).toBe(true);
    // Whatever the length, the text fits the room beside the ring.
    for (const n of [5, 14, 23, 30, 80]) {
      const h = hostText("a".repeat(n));
      expect(h.text.length * h.size * 0.56).toBeLessThanOrEqual(690 + 36 * 0.56);
    }
  });
});

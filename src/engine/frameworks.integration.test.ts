import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { audit } from "./audit";
import { createFetcher } from "./safe-fetch";
import type { UrlPolicy } from "./url";

/**
 * Real servers on this computer, so the real fetcher runs the framework checks
 * end to end: content types, extra requests for source maps, redirects and all.
 * The usual policy refuses loopback, so these tests allow exactly 127.0.0.1.
 */
const loopbackOnly: UrlPolicy = { isAllowedAddress: (ip) => ip === "127.0.0.1", allowedPorts: null };
const fetch = createFetcher({ policy: loopbackOnly });

const STRIPE = "sk_live_" + "Zx9Yw8Vv7Uu6Tt5Ss4Rr3Qq2";
const MAP = JSON.stringify({ version: 3, file: "main.js", sources: ["../src/App.tsx"], mappings: "AAAA" });

/** A badly made React app: empty shell, starter title, a development script and a leaked key. */
const FLAWED = `<!doctype html><html lang="en"><head><title>Vite + React</title>
<script type="module" src="/@vite/client"></script>
<script>window.__config = { stripeSecret: "${STRIPE}" };</script>
<script type="module" src="/assets/index-9f3a.js"></script></head>
<body><div id="root"></div></body></html>`;

/** A well made one: content in the HTML, a real title, production scripts, no maps. */
const FINE = `<!doctype html><html lang="en"><head><title>Bikes in Leeds</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<script src="/assets/fine-1c2d.js" defer></script></head>
<body><div id="root"><h1>Bicycles for everyone in Leeds</h1><p>We repair and sell bikes.</p></div></body></html>`;

let server: http.Server;
let base: string;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const [path] = (req.url ?? "/").split("?");
    if (path === "/flawed") {
      res.setHeader("content-type", "text/html");
      res.end(FLAWED);
    } else if (path === "/fine") {
      res.setHeader("content-type", "text/html");
      res.end(FINE);
    } else if (path === "/assets/index-9f3a.js" || path === "/assets/fine-1c2d.js") {
      res.setHeader("content-type", "text/javascript");
      res.end("console.log(1)");
    } else if (path === "/assets/index-9f3a.js.map") {
      // Served the way real hosts do: as JSON, not HTML.
      res.setHeader("content-type", "application/json");
      res.end(MAP);
    } else {
      res.writeHead(404).end("nope");
    }
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((done) => server.close(() => done()));
});

const ids = (report: Awaited<ReturnType<typeof audit>>, severity: string) =>
  report.issues.filter((i) => i.severity === severity).map((i) => i.checkId);

describe("framework checks, end to end", () => {
  it("catches every flaw in a badly made React app", async () => {
    const report = await audit(`${base}/flawed`, { fetch });
    const found = report.issues.map((i) => i.checkId);
    expect(found).toEqual(expect.arrayContaining([
      "seo.client-rendered",
      "seo.starter-template",
      "security.dev-build",
      "security.exposed-secrets",
      "security.source-maps",
    ]));
    expect(ids(report, "high")).toContain("security.exposed-secrets");
    expect(ids(report, "medium")).toEqual(expect.arrayContaining(["seo.client-rendered", "seo.starter-template", "security.dev-build"]));
    expect(ids(report, "low")).toContain("security.source-maps");
    expect(report.failedChecks).toEqual([]);
  });

  it("keeps the leaked key out of the stored report", async () => {
    const report = await audit(`${base}/flawed`, { fetch });
    expect(JSON.stringify(report)).not.toContain(STRIPE);
    expect(JSON.stringify(report)).not.toContain("Zx9Yw8Vv7Uu6");
  });

  it("scores the flawed app lower than a good one", async () => {
    const bad = await audit(`${base}/flawed`, { fetch });
    const good = await audit(`${base}/fine`, { fetch });
    expect(bad.scores.security).toBeLessThan(good.scores.security);
    expect(bad.scores.seo).toBeLessThan(good.scores.seo);
  });

  it("finds nothing wrong with a well made one", async () => {
    const report = await audit(`${base}/fine`, { fetch });
    const mine = report.issues.filter((i) => /client-rendered|starter|dev-build|exposed-secrets|source-maps/.test(i.checkId));
    // Its script has no map (that address is a 404), so the source-map check passes too.
    expect(mine.map((i) => [i.checkId, i.severity]).sort()).toEqual([
      ["security.dev-build", "pass"],
      ["security.exposed-secrets", "pass"],
      ["security.source-maps", "pass"],
      ["seo.client-rendered", "pass"],
    ]);
  });
});

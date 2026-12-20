import http from "node:http";
import type { AddressInfo } from "node:net";
import zlib from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuditError } from "./errors";
import { createFetcher, guardedLookup } from "./safe-fetch";
import { isPublicIp } from "./ip";
import type { UrlPolicy } from "./url";

/**
 * A real server on this computer, so the real network code runs. The usual
 * policy would refuse it, so these tests allow exactly 127.0.0.1.
 */
const loopbackOnly: UrlPolicy = {
  isAllowedAddress: (ip) => ip === "127.0.0.1",
  allowedPorts: null,
};

let server: http.Server;
let base: string;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const path = req.url ?? "/";
    if (path === "/page") {
      res.setHeader("content-type", "text/html");
      res.setHeader("x-custom", "yes");
      res.end("<html><body>hello</body></html>");
    } else if (path === "/hop1") {
      res.writeHead(302, { location: "/hop2" }).end();
    } else if (path === "/hop2") {
      res.writeHead(301, { location: "/page" }).end();
    } else if (path === "/to-metadata") {
      res.writeHead(302, { location: "http://169.254.169.254/latest/meta-data/" }).end();
    } else if (path === "/to-localhost") {
      res.writeHead(302, { location: "http://localhost/admin" }).end();
    } else if (path === "/to-other-port") {
      res.writeHead(302, { location: `http://127.0.0.1:${(server.address() as AddressInfo).port}/page` }).end();
    } else if (path === "/loop") {
      res.writeHead(302, { location: "/loop" }).end();
    } else if (path === "/big") {
      res.setHeader("content-type", "text/html");
      res.end("x".repeat(500_000));
    } else if (path === "/gzip") {
      res.setHeader("content-type", "text/html");
      res.setHeader("content-encoding", "gzip");
      res.end(zlib.gzipSync("<p>zipped hello</p>"));
    } else if (path === "/bomb") {
      // About 5 KB on the wire, 20 MB once unpacked.
      res.setHeader("content-type", "text/html");
      res.setHeader("content-encoding", "gzip");
      res.end(zlib.gzipSync(Buffer.alloc(20_000_000, "a")));
    } else if (path === "/image") {
      res.setHeader("content-type", "image/png");
      res.end(Buffer.alloc(1000));
    } else if (path === "/slow") {
      // Never answers.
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

async function failure(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error instanceof AuditError ? error.code : `other: ${String(error)}`;
  }
  return "no error";
}

describe("createFetcher", () => {
  const fetcher = createFetcher({ policy: loopbackOnly });

  it("fetches a page and its headers", async () => {
    const result = await fetcher(`${base}/page`);
    expect(result.status).toBe(200);
    expect(result.body).toContain("hello");
    expect(result.headers["x-custom"]).toBe("yes");
    expect(result.truncated).toBe(false);
    expect(result.redirects).toEqual([]);
  });

  it("follows redirects and says where it ended up", async () => {
    const result = await fetcher(`${base}/hop1`);
    expect(result.url).toBe(`${base}/page`);
    expect(result.redirects).toEqual([`${base}/hop1`, `${base}/hop2`]);
    expect(result.body).toContain("hello");
  });

  it("returns error pages instead of throwing", async () => {
    const result = await fetcher(`${base}/missing`);
    expect(result.status).toBe(404);
  });

  it("refuses a redirect to the cloud metadata address", async () => {
    expect(await failure(fetcher(`${base}/to-metadata`))).toBe("blocked");
  });

  it("refuses a redirect to localhost", async () => {
    expect(await failure(fetcher(`${base}/to-localhost`))).toBe("blocked");
  });

  it("gives up on a redirect loop", async () => {
    expect(await failure(fetcher(`${base}/loop`))).toBe("too-many-redirects");
  });

  it("stops reading a page that's too big", async () => {
    const result = await createFetcher({ policy: loopbackOnly, maxBytes: 10_000 })(`${base}/big`);
    expect(result.truncated).toBe(true);
    expect(result.body.length).toBe(10_000);
  });

  it("unpacks compressed pages", async () => {
    expect((await fetcher(`${base}/gzip`)).body).toBe("<p>zipped hello</p>");
  });

  it("stops a compressed file that unpacks into something huge", async () => {
    const result = await createFetcher({ policy: loopbackOnly, maxBytes: 100_000 })(`${base}/bomb`);
    expect(result.truncated).toBe(true);
    expect(result.body.length).toBe(100_000);
  });

  it("doesn't download images or other non-text files", async () => {
    const result = await fetcher(`${base}/image`);
    expect(result.status).toBe(200);
    expect(result.body).toBe("");
  });

  it("times out on a website that never answers", async () => {
    const quick = createFetcher({ policy: loopbackOnly, timeoutMs: 300 });
    expect(await failure(quick(`${base}/slow`))).toBe("timeout");
  });

  it("says so when nothing is listening", async () => {
    expect(await failure(fetcher("http://127.0.0.1:1/"))).toBe("unreachable");
  });
});

describe("the normal rules", () => {
  it("refuse a server on this computer", async () => {
    // The same server the tests above reach, but with the default policy.
    expect(await failure(createFetcher()(`${base}/page`))).toBe("blocked");
  });

  it("refuse unusual ports and internal addresses before connecting", async () => {
    const fetcher = createFetcher();
    expect(await failure(fetcher("http://169.254.169.254/latest/meta-data/"))).toBe("blocked");
    expect(await failure(fetcher("http://localhost/"))).toBe("blocked");
    expect(await failure(fetcher("https://example.com:8443/"))).toBe("blocked");
  });
});

describe("guardedLookup", () => {
  const lookup = (addresses: string[], options: { all?: boolean } = {}) =>
    new Promise<{ error: string | null; result: unknown }>((done) => {
      const resolver = (
        _host: string,
        _options: unknown,
        callback: (err: null, found: { address: string; family: number }[]) => void,
      ) => callback(null, addresses.map((address) => ({ address, family: address.includes(":") ? 6 : 4 })));
      guardedLookup(
        { isAllowedAddress: isPublicIp, allowedPorts: null },
        resolver as never,
      )("example.test", options, (err: NodeJS.ErrnoException | null, address) =>
        done({ error: err ? (err.code ?? "error") : null, result: address }),
      );
    });

  it("passes a name that points at public addresses", async () => {
    expect((await lookup(["93.184.216.34"])).error).toBeNull();
    expect((await lookup(["93.184.216.34", "2606:4700:4700::1111"], { all: true })).error).toBeNull();
  });

  it("blocks a name that points at a private address", async () => {
    expect((await lookup(["127.0.0.1"])).error).toBe("ESITESCOPE_BLOCKED");
    expect((await lookup(["10.1.2.3"], { all: true })).error).toBe("ESITESCOPE_BLOCKED");
  });

  it("blocks a name with one public and one private address", async () => {
    expect((await lookup(["93.184.216.34", "192.168.0.10"], { all: true })).error).toBe("ESITESCOPE_BLOCKED");
  });

  it("blocks a name with no addresses", async () => {
    expect((await lookup([])).error).toBe("ESITESCOPE_BLOCKED");
  });
});

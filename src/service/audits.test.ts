import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createAudit, getAudit, markDone, openDb, type Db } from "@/db";
import { AuditError, type AuditReport } from "@/engine";
import { lookup, runJob, submit, type Deps } from "./audits";

let db: Db;
beforeAll(async () => {
  db = await openDb();
}, 30_000);
afterAll(() => db.close());
beforeEach(async () => {
  await db.exec("DELETE FROM audits; DELETE FROM rate_limits;");
});

const report = (url: string): AuditReport => ({
  input: url,
  url,
  status: 200,
  redirects: [],
  fetchedAt: "2026-01-01T00:00:00.000Z",
  durationMs: 5,
  scores: { security: 90, seo: 80, accessibility: 100, performance: null, overall: 90 },
  issues: [],
  pagespeed: null,
  pagespeedError: null,
  failedChecks: [],
});

/** Collects scheduled jobs so a test decides when they run. */
function setup(over: Partial<Deps> = {}) {
  const queue: (() => Promise<void>)[] = [];
  const runs: string[] = [];
  const deps: Deps = {
    db,
    run: async (url) => {
      runs.push(url);
      return report(url);
    },
    schedule: (task) => queue.push(task),
    // Never run cleanup by chance in tests; the cleanup tests ask for it.
    random: () => 1,
    ...over,
  };
  const drain = async () => {
    while (queue.length) await queue.shift()!();
  };
  return { deps, queue, runs, drain };
}

const post = (body: unknown, raw?: string) =>
  new Request("http://x/api/audits", { method: "POST", body: raw ?? JSON.stringify(body) });

describe("submit", () => {
  it("queues an audit and returns its id straight away", async () => {
    const { deps, queue, runs } = setup();
    const reply = await submit(deps, post({ url: "example.com" }));
    expect(reply.status).toBe(202);
    expect(reply.body).toMatchObject({ status: "queued", cached: false });
    expect(reply.body.id).toMatch(/^[A-Za-z0-9_-]{12}$/);
    expect(queue).toHaveLength(1);
    expect(runs).toEqual([]); // nothing has run yet: the reply doesn't wait for it
  });

  it("audits the normalised address", async () => {
    const { deps, drain, runs } = setup();
    await submit(deps, post({ url: "  Example.com/pricing#top " }));
    await drain();
    expect(runs).toEqual(["https://example.com/pricing"]);
  });

  it.each([
    ["no body", undefined, "invalid-request"],
    ["a body that isn't JSON", "hello", "invalid-request"],
    ["no url", {}, "invalid-url"],
    ["a url that isn't text", { url: 42 }, "invalid-url"],
    ["an empty url", { url: "  " }, "invalid-url"],
    ["a file address", { url: "file:///etc/passwd" }, "invalid-url"],
    ["localhost", { url: "localhost" }, "blocked"],
    ["the metadata address", { url: "http://169.254.169.254/" }, "blocked"],
    ["a private address in disguise", { url: "http://0x7f.1/" }, "blocked"],
    ["an odd port", { url: "https://example.com:6379/" }, "blocked"],
  ])("refuses %s with a 400, and starts nothing", async (_name, body, code) => {
    const { deps, queue } = setup();
    const request = body === undefined ? post(null, "") : typeof body === "string" ? post(null, body) : post(body);
    const reply = await submit(deps, request);
    expect(reply.status).toBe(400);
    expect(reply.body).toEqual({ error: { code, message: expect.any(String) } });
    expect(queue).toHaveLength(0);
    expect(await db.query("SELECT 1 FROM audits")).toEqual([]);
  });

  it("refuses an oversized request", async () => {
    const { deps } = setup();
    const reply = await submit(deps, post({ url: "example.com", pad: "x".repeat(5000) }));
    expect(reply.status).toBe(413);
  });

  it("reuses a recent finished audit instead of running again", async () => {
    const { deps, drain, runs } = setup();
    const first = await submit(deps, post({ url: "example.com" }));
    await drain();
    const second = await submit(deps, post({ url: "https://example.com/" }));
    expect(second.status).toBe(200);
    expect(second.body).toMatchObject({ id: first.body.id, status: "done", cached: true });
    expect(runs).toHaveLength(1);
  });

  it("runs again once the old result is too old", async () => {
    const { deps, drain, runs } = setup({ cacheMs: 1000 });
    const first = await submit(deps, post({ url: "example.com" }));
    await drain();
    await db.query("UPDATE audits SET finished_at = now() - interval '1 hour' WHERE id = $1", [first.body.id]);
    const again = await submit(deps, post({ url: "example.com" }));
    expect(again.body.id).not.toBe(first.body.id);
    await drain();
    expect(runs).toHaveLength(2);
  });

  it("points a second click at the audit already in progress", async () => {
    const { deps, queue } = setup();
    const first = await submit(deps, post({ url: "example.com" }));
    const second = await submit(deps, post({ url: "example.com" }));
    expect(second.body.id).toBe(first.body.id);
    expect(queue).toHaveLength(1);
  });

  it("says it's busy when too many audits are running", async () => {
    const { deps } = setup({ maxActive: 2 });
    await submit(deps, post({ url: "a.example.com" }));
    await submit(deps, post({ url: "b.example.com" }));
    const reply = await submit(deps, post({ url: "c.example.com" }));
    expect(reply.status).toBe(503);
    expect(reply.body).toMatchObject({ error: { code: "busy" } });
  });
});

describe("lookup", () => {
  it("follows an audit from queued to done, with the report", async () => {
    const { deps, drain } = setup();
    const { body } = await submit(deps, post({ url: "example.com" }));
    const id = body.id as string;

    const waiting = await lookup(deps, id);
    expect(waiting.body).toMatchObject({ status: "queued", report: null });

    await drain();
    const done = await lookup(deps, id);
    expect(done.status).toBe(200);
    expect(done.body).toMatchObject({ status: "done", url: "https://example.com/" });
    expect((done.body.report as AuditReport).scores.overall).toBe(90);
  });

  it("shows a failed audit with a message the visitor can read", async () => {
    const { deps, drain } = setup({
      run: async () => {
        throw new AuditError("unreachable", "We couldn't find that website. Check the spelling.");
      },
    });
    const { body } = await submit(deps, post({ url: "nowhere.example" }));
    await drain();
    const reply = await lookup(deps, body.id as string);
    expect(reply.body).toMatchObject({ status: "failed", error: "We couldn't find that website. Check the spelling.", report: null });
  });

  it("hides the details of an unexpected crash", async () => {
    const { deps, drain } = setup({
      run: async () => {
        throw new Error("connect ECONNREFUSED 10.1.2.3:5432 password=hunter2");
      },
    });
    const { body } = await submit(deps, post({ url: "example.com" }));
    await drain();
    const reply = await lookup(deps, body.id as string);
    expect(JSON.stringify(reply.body)).not.toContain("hunter2");
    expect(reply.body.error).toMatch(/Something went wrong/);
  });

  it("gives up on an audit that never finished", async () => {
    const { deps } = setup();
    const { body } = await submit(deps, post({ url: "example.com" }));
    await db.query("UPDATE audits SET created_at = now() - interval '10 minutes' WHERE id = $1", [body.id]);
    const reply = await lookup(deps, body.id as string);
    expect(reply.body).toMatchObject({ status: "failed" });
  });

  it("404s for an unknown id and for ids that aren't ids", async () => {
    const { deps } = setup();
    for (const id of ["abcdefghijkl", "short", "../../etc/passwd", "'; DROP TABLE audits;--", "a".repeat(200)]) {
      const reply = await lookup(deps, id);
      expect(reply.status, id).toBe(404);
    }
  });
});

describe("runJob", () => {
  it("never throws, even when the database call fails", async () => {
    const broken: Deps = {
      db: { ...db, query: async () => { throw new Error("db down"); } },
      run: async (u) => report(u),
      schedule: () => {},
    };
    await expect(runJob(broken, "abcdefghijkl", "https://example.com/")).resolves.toBeUndefined();
  });
});

describe("rate limits", () => {
  const limits = {
    attempts: { max: 100, windowSec: 60 },
    perVisitorHour: { max: 2, windowSec: 3600 },
    perVisitorDay: { max: 100, windowSec: 86_400 },
    perHost: { max: 3, windowSec: 3600 },
  };

  beforeEach(async () => {
    await db.exec("DELETE FROM rate_limits");
  });

  it("stops a visitor after their hourly allowance, with a Retry-After", async () => {
    const { deps } = setup({ limits });
    expect((await submit(deps, post({ url: "a.example.com" }), "visitor1")).status).toBe(202);
    expect((await submit(deps, post({ url: "b.example.com" }), "visitor1")).status).toBe(202);
    const third = await submit(deps, post({ url: "c.example.com" }), "visitor1");
    expect(third.status).toBe(429);
    expect(third.body).toMatchObject({ error: { code: "rate-limited" } });
    expect(Number(third.headers?.["retry-after"])).toBeGreaterThan(0);
    expect((third.body.error as { message: string }).message).toMatch(/try again in/);
  });

  it("gives each visitor their own allowance", async () => {
    const { deps } = setup({ limits });
    await submit(deps, post({ url: "a.example.com" }), "visitor1");
    await submit(deps, post({ url: "b.example.com" }), "visitor1");
    expect((await submit(deps, post({ url: "c.example.com" }), "visitor2")).status).toBe(202);
  });

  it("doesn't count answers from the cache or an audit already running", async () => {
    const { deps, drain } = setup({ limits });
    await submit(deps, post({ url: "a.example.com" }), "v");
    await drain();
    for (let i = 0; i < 6; i++) {
      expect((await submit(deps, post({ url: "a.example.com" }), "v")).status).toBe(200);
    }
    // Only one new audit has been used up, so there's still one left.
    expect((await submit(deps, post({ url: "b.example.com" }), "v")).status).toBe(202);
  });

  it("limits how often one website can be audited, whoever asks", async () => {
    const { deps } = setup({ limits });
    for (const [i, path] of ["a", "b", "c"].entries()) {
      expect((await submit(deps, post({ url: `target.example.com/${path}` }), `visitor${i}`)).status).toBe(202);
    }
    const fourth = await submit(deps, post({ url: "target.example.com/d" }), "visitor9");
    expect(fourth.status).toBe(429);
    // Other websites are unaffected.
    expect((await submit(deps, post({ url: "other.example.com" }), "visitor9")).status).toBe(202);
  });

  it("limits rapid-fire requests, even bad ones, before doing any work", async () => {
    const { deps } = setup({ limits: { ...limits, attempts: { max: 2, windowSec: 60 } } });
    expect((await submit(deps, post({ url: "localhost" }), "spammer")).status).toBe(400);
    expect((await submit(deps, post({ url: "localhost" }), "spammer")).status).toBe(400);
    expect((await submit(deps, post({ url: "localhost" }), "spammer")).status).toBe(429);
  });

  it("starts no job for a refused request", async () => {
    const { deps, queue } = setup({ limits: { ...limits, perVisitorHour: { max: 0, windowSec: 3600 } } });
    expect((await submit(deps, post({ url: "a.example.com" }), "v")).status).toBe(429);
    expect(queue).toHaveLength(0);
    expect(await db.query("SELECT 1 FROM audits")).toEqual([]);
  });

  it("stores the hashed visitor id with the audit, never an address", async () => {
    const { deps } = setup({ limits });
    const { body } = await submit(deps, post({ url: "a.example.com" }), "abc123hash");
    const rows = await db.query<{ ip_hash: string }>("SELECT ip_hash FROM audits WHERE id = $1", [body.id]);
    expect(rows[0].ip_hash).toBe("abc123hash");
  });
});

describe("job timeout and logging", () => {
  it("stops an audit that runs too long and says so", async () => {
    const { deps, drain } = setup({ jobTimeoutMs: 50, run: () => new Promise(() => {}) });
    const { body } = await submit(deps, post({ url: "slow.example.com" }));
    await drain();
    const reply = await lookup(deps, body.id as string);
    expect(reply.body).toMatchObject({ status: "failed", error: "The audit took too long. Please try again." });
  });

  it("logs what happened without personal details", async () => {
    const events: [string, Record<string, unknown> | undefined][] = [];
    const log = (event: string, fields?: Record<string, unknown>) => void events.push([event, fields]);
    const { deps, drain } = setup({ log });
    await submit(deps, post({ url: "https://logged.example.com/secret-path?token=abc" }), "hashvalue");
    await drain();
    expect(events.map((e) => e[0])).toEqual(["audit.queued", "audit.finished"]);
    const text = JSON.stringify(events);
    expect(text).toContain("logged.example.com");
    expect(text).not.toContain("secret-path");
    expect(text).not.toContain("token=abc");
    expect(text).not.toContain("hashvalue");
  });

  it("logs failures with a code but not the error text", async () => {
    const events: string[] = [];
    const { deps, drain } = setup({
      log: (event, fields) => void events.push(event + JSON.stringify(fields)),
      run: async () => {
        throw new Error("secret internal detail");
      },
    });
    await submit(deps, post({ url: "fail.example.com" }));
    await drain();
    expect(events.join()).toContain("audit.failed");
    expect(events.join()).toContain('"code":"internal"');
    expect(events.join()).not.toContain("secret internal detail");
  });
});

describe("cleanup", () => {
  it("now and then deletes expired reports after an audit is queued", async () => {
    const { deps, queue, drain } = setup({ random: () => 0, retentionDays: 90 });
    const old = await createAudit(db, { url: "https://old.example.com/", host: "old.example.com" });
    await markDone(db, old, report("https://old.example.com/"));
    await db.query("UPDATE audits SET finished_at = now() - interval '200 days' WHERE id = $1", [old]);
    await submit(deps, post({ url: "new.example.com" }));
    expect(queue).toHaveLength(2); // the audit, and the cleanup
    await drain();
    expect(await getAudit(db, old)).toBeNull();
  });

  it("usually doesn't, so most audits queue exactly one job", async () => {
    const { deps, queue } = setup({ random: () => 0.5 });
    await submit(deps, post({ url: "new.example.com" }));
    expect(queue).toHaveLength(1);
  });

  it("never lets a failed cleanup break the audit", async () => {
    const { deps, drain } = setup({ random: () => 0 });
    const { body } = await submit(deps, post({ url: "new.example.com" }));
    await db.exec("ALTER TABLE rate_limits RENAME TO rate_limits_gone");
    try {
      await expect(drain()).resolves.toBeUndefined();
    } finally {
      await db.exec("ALTER TABLE rate_limits_gone RENAME TO rate_limits");
    }
    expect((await lookup(deps, body.id as string)).body).toMatchObject({ status: "done" });
  });
});

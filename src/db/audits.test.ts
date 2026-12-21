import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { AuditReport } from "@/engine";
import {
  countActive, createAudit, failIfStale, findInProgress, findRecentDone, getAudit,
  markDone, markFailed, markRunning, newId,
} from "./audits";
import { migrate, openDb, type Db } from "./db";
import { migrations } from "./migrations";

let db: Db;

beforeAll(async () => {
  db = await openDb(); // in memory: a real Postgres, thrown away afterwards
}, 30_000);

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await db.exec("DELETE FROM audits");
});

const report = (overall = 80): AuditReport => ({
  input: "example.com",
  url: "https://example.com/",
  status: 200,
  redirects: [],
  fetchedAt: "2026-01-01T00:00:00.000Z",
  durationMs: 10,
  scores: { security: 70, seo: 90, accessibility: 100, performance: null, overall },
  issues: [{ checkId: "x", category: "seo", severity: "low", title: "t", explain: "e" }],
  pagespeed: null,
  pagespeedError: null,
  failedChecks: [],
});

const make = () => createAudit(db, { url: "https://example.com/", host: "example.com" });

describe("migrations", () => {
  it("can run again without changing anything", async () => {
    await migrate(db);
    await migrate(db);
    const rows = await db.query("SELECT id FROM schema_migrations");
    expect(rows).toHaveLength(migrations.length);
  });
});

describe("audit storage", () => {
  it("makes short ids that are safe in a web address", () => {
    const ids = new Set(Array.from({ length: 200 }, newId));
    expect(ids.size).toBe(200);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9_-]{12}$/);
  });

  it("starts an audit as queued", async () => {
    const id = await make();
    const record = await getAudit(db, id);
    expect(record).toMatchObject({ id, url: "https://example.com/", host: "example.com", status: "queued", report: null, scores: null });
    expect(new Date(record!.createdAt).getTime()).toBeGreaterThan(0);
  });

  it("returns null for an id that doesn't exist, or looks like an attack", async () => {
    expect(await getAudit(db, "nope")).toBeNull();
    expect(await getAudit(db, "'; DROP TABLE audits; --")).toBeNull();
    expect(await db.query("SELECT 1 FROM audits")).toEqual([]); // table still there
  });

  it("goes queued, running, done, and keeps the whole report", async () => {
    const id = await make();
    await markRunning(db, id);
    expect((await getAudit(db, id))?.status).toBe("running");
    await markDone(db, id, report(77));
    const done = await getAudit(db, id);
    expect(done?.status).toBe("done");
    expect(done?.scores?.overall).toBe(77);
    expect(done?.report?.issues[0].title).toBe("t");
    expect(done?.finishedAt).not.toBeNull();
  });

  it("records a failure with its message", async () => {
    const id = await make();
    await markFailed(db, id, "We couldn't find that website.");
    expect(await getAudit(db, id)).toMatchObject({ status: "failed", error: "We couldn't find that website." });
  });

  it("only treats a done audit as reusable, and only while it's fresh", async () => {
    const id = await make();
    expect(await findRecentDone(db, "https://example.com/", 3_600_000)).toBeNull();
    await markDone(db, id, report());
    expect(await findRecentDone(db, "https://example.com/", 3_600_000)).toBe(id);
    expect(await findRecentDone(db, "https://other.com/", 3_600_000)).toBeNull();
    await db.query("UPDATE audits SET finished_at = now() - interval '2 hours' WHERE id = $1", [id]);
    expect(await findRecentDone(db, "https://example.com/", 3_600_000)).toBeNull();
  });

  it("finds an audit already in progress, but not a failed one", async () => {
    const id = await make();
    expect(await findInProgress(db, "https://example.com/")).toBe(id);
    await markFailed(db, id, "x");
    expect(await findInProgress(db, "https://example.com/")).toBeNull();
  });

  it("counts the audits that are waiting or running", async () => {
    const a = await make();
    await make();
    const c = await make();
    await markDone(db, c, report());
    expect(await countActive(db)).toBe(2);
    await markFailed(db, a, "x");
    expect(await countActive(db)).toBe(1);
  });

  it("gives up on audits stuck for over 5 minutes, and leaves fresh and finished ones alone", async () => {
    const stuck = await make();
    const fresh = await make();
    const done = await make();
    await markDone(db, done, report());
    await db.query("UPDATE audits SET created_at = now() - interval '10 minutes' WHERE id = ANY($1)", [[stuck, done]]);
    for (const id of [stuck, fresh, done]) await failIfStale(db, id);
    expect((await getAudit(db, stuck))?.status).toBe("failed");
    expect((await getAudit(db, stuck))?.error).toMatch(/took too long/);
    expect((await getAudit(db, fresh))?.status).toBe("queued");
    expect((await getAudit(db, done))?.status).toBe("done");
  });
});

describe("opening a database in a folder that doesn't exist yet", () => {
  it("creates the folders it needs", async () => {
    const { mkdtemp, rm } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const root = await mkdtemp(join(tmpdir(), "sitescope-"));
    try {
      const fresh = await openDb({ dataDir: join(root, "a", "b", "pglite") });
      const id = await createAudit(fresh, { url: "https://example.com/", host: "example.com" });
      expect((await getAudit(fresh, id))?.status).toBe("queued");
      await fresh.close();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 30_000);
});

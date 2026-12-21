import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hit } from "@/lib/rate-limit";
import { purge } from "@/service/maintenance";
import { createAudit, failIfStale, findInProgress, getAudit, markDone, markFailed, markRunning } from "./audits";
import { openDb, type Db } from "./db";
import type { AuditReport } from "@/engine";

/**
 * The production path: the app connects with the `pg` driver over the real
 * Postgres network protocol, the way it would to a hosted database. There's
 * no Postgres installed here, so PGlite plays the server, exposed on a local
 * port. The driver, connection pool and wire protocol are all real.
 */
let backend: PGlite;
let server: PGLiteSocketServer;
let db: Db;

beforeAll(async () => {
  backend = await PGlite.create();
  server = new PGLiteSocketServer({ db: backend, port: 0, host: "127.0.0.1", maxConnections: 5 });
  await server.start();
  db = await openDb({ url: `postgres://postgres:postgres@${server.getServerConn()}/postgres?sslmode=disable` });
}, 60_000);

afterAll(async () => {
  await db?.close();
  await server?.stop();
  await backend?.close();
});

const report = { scores: { security: 1, seo: 1, accessibility: 1, performance: null, overall: 77 }, issues: [] } as unknown as AuditReport;

describe("the Postgres driver path (pg over the wire)", () => {
  it("runs the migrations and keeps its record of them", async () => {
    const tables = await db.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name",
    );
    expect(tables.map((t) => t.table_name)).toEqual(expect.arrayContaining(["audits", "rate_limits", "schema_migrations"]));
  });

  it("stores an audit through its whole life, including the JSON report", async () => {
    const id = await createAudit(db, { url: "https://example.com/", host: "example.com", ipHash: "abc" });
    expect(await findInProgress(db, "https://example.com/")).toBe(id);
    await markRunning(db, id);
    await markDone(db, id, report);
    const record = await getAudit(db, id);
    expect(record?.status).toBe("done");
    expect(record?.scores?.overall).toBe(77);
    expect(typeof record?.createdAt).toBe("string");
    expect(new Date(record!.createdAt).getTime()).toBeGreaterThan(0);
  });

  it("records failures and gives up on stale audits", async () => {
    const failed = await createAudit(db, { url: "https://a.example.com/", host: "a.example.com" });
    await markFailed(db, failed, "nope");
    expect((await getAudit(db, failed))?.error).toBe("nope");

    const stuck = await createAudit(db, { url: "https://b.example.com/", host: "b.example.com" });
    await db.query("UPDATE audits SET created_at = now() - interval '10 minutes' WHERE id = $1", [stuck]);
    await failIfStale(db, stuck);
    expect((await getAudit(db, stuck))?.status).toBe("failed");
  });

  it("counts rate limits correctly, even with many requests at once", async () => {
    const results = await Promise.all(
      Array.from({ length: 10 }, () => hit(db, "wire-burst", { max: 4, windowSec: 60 }, Date.UTC(2026, 0, 1, 12, 0, 10))),
    );
    expect(results.filter((r) => r.allowed)).toHaveLength(4);
    expect(new Set(results.map((r) => r.count)).size).toBe(10);
  });

  it("cleans up old data", async () => {
    const old = await createAudit(db, { url: "https://old.example.com/", host: "old.example.com" });
    await markDone(db, old, report);
    await db.query("UPDATE audits SET finished_at = now() - interval '200 days' WHERE id = $1", [old]);
    expect((await purge(db, 90)).audits).toBeGreaterThanOrEqual(1);
    expect(await getAudit(db, old)).toBeNull();
  });

  it("treats hostile text as plain data", async () => {
    expect(await getAudit(db, "'; DROP TABLE audits; --")).toBeNull();
    expect(await db.query("SELECT count(*) AS n FROM audits")).toHaveLength(1);
  });
});

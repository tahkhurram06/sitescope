import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createAudit, getAudit, markDone, openDb, type Db } from "@/db";
import type { AuditReport } from "@/engine";
import { hit } from "@/lib/rate-limit";
import { budgeted } from "./budget";
import { checkDatabase } from "./health";
import { purge } from "./maintenance";

let db: Db;
beforeAll(async () => {
  db = await openDb();
}, 30_000);
afterAll(() => db.close());
beforeEach(async () => {
  await db.exec("DELETE FROM audits; DELETE FROM rate_limits;");
});

const report = { scores: { overall: 80 }, issues: [] } as unknown as AuditReport;
const make = () => createAudit(db, { url: "https://example.com/", host: "example.com" });

describe("purge", () => {
  it("removes old finished audits and keeps recent ones", async () => {
    const old = await make();
    const fresh = await make();
    await markDone(db, old, report);
    await markDone(db, fresh, report);
    await db.query("UPDATE audits SET finished_at = now() - interval '100 days' WHERE id = $1", [old]);
    const removed = await purge(db, 90);
    expect(removed.audits).toBe(1);
    expect(await getAudit(db, old)).toBeNull();
    expect(await getAudit(db, fresh)).not.toBeNull();
  });

  it("removes audits stuck unfinished for over a day, but not recent ones", async () => {
    const stuck = await make();
    const recent = await make();
    await db.query("UPDATE audits SET created_at = now() - interval '2 days' WHERE id = $1", [stuck]);
    await purge(db, 90);
    expect(await getAudit(db, stuck)).toBeNull();
    expect(await getAudit(db, recent)).not.toBeNull();
  });

  it("clears old visitor counters", async () => {
    await hit(db, "old", { max: 1, windowSec: 60 }, Date.now() - 5 * 86_400_000);
    await hit(db, "new", { max: 1, windowSec: 60 });
    expect((await purge(db, 90)).counters).toBe(1);
    expect(await db.query("SELECT key FROM rate_limits")).toEqual([{ key: "new" }]);
  });
});

describe("budgeted speed test", () => {
  it("runs the speed test until the daily cap, then refuses with a plain message", async () => {
    let calls = 0;
    const runner = budgeted(
      async () => {
        calls += 1;
        throw new Error("stub: no real test");
      },
      db,
      2,
    );
    await expect(runner("https://example.com/")).rejects.toThrow("stub");
    await expect(runner("https://example.com/")).rejects.toThrow("stub");
    await expect(runner("https://example.com/")).rejects.toThrow(/limit for today/);
    expect(calls).toBe(2);
  });
});

describe("checkDatabase", () => {
  it("is true for a working database and false for a broken one, without throwing", async () => {
    expect(await checkDatabase(db)).toBe(true);
    const broken = { ...db, query: async () => { throw new Error("down"); } };
    expect(await checkDatabase(broken)).toBe(false);
  });
});

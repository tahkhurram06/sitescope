import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { openDb, type Db } from "@/db";
import { hit, waitText } from "./rate-limit";

let db: Db;
beforeAll(async () => {
  db = await openDb();
}, 30_000);
afterAll(() => db.close());
beforeEach(async () => {
  await db.exec("DELETE FROM rate_limits");
});

const LIMIT = { max: 3, windowSec: 60 };
const T0 = Date.UTC(2026, 0, 1, 12, 0, 10); // ten seconds into a minute

describe("hit", () => {
  it("allows up to the limit, then refuses", async () => {
    const results = [];
    for (let i = 0; i < 5; i++) results.push(await hit(db, "k", LIMIT, T0));
    expect(results.map((r) => r.allowed)).toEqual([true, true, true, false, false]);
    expect(results.map((r) => r.count)).toEqual([1, 2, 3, 4, 5]);
  });

  it("tells a refused visitor how long until the window ends", async () => {
    for (let i = 0; i < 3; i++) await hit(db, "k", LIMIT, T0);
    const refused = await hit(db, "k", LIMIT, T0);
    expect(refused.allowed).toBe(false);
    expect(refused.retryAfterSec).toBe(50); // the window ends at :60, it's :10 now
  });

  it("starts fresh in the next window", async () => {
    for (let i = 0; i < 4; i++) await hit(db, "k", LIMIT, T0);
    const later = await hit(db, "k", LIMIT, T0 + 60_000);
    expect(later).toMatchObject({ allowed: true, count: 1 });
  });

  it("keeps different keys apart", async () => {
    for (let i = 0; i < 4; i++) await hit(db, "visitor:a", LIMIT, T0);
    expect((await hit(db, "visitor:b", LIMIT, T0)).allowed).toBe(true);
  });

  it("can't be beaten by sending requests at the same moment", async () => {
    const results = await Promise.all(Array.from({ length: 12 }, () => hit(db, "burst", LIMIT, T0)));
    expect(results.filter((r) => r.allowed)).toHaveLength(3);
    expect(new Set(results.map((r) => r.count)).size).toBe(12); // each request got its own count
  });

  it("treats a key with odd characters as plain text", async () => {
    const key = "x'); DROP TABLE rate_limits; --";
    expect((await hit(db, key, LIMIT, T0)).allowed).toBe(true);
    expect(await db.query("SELECT 1 FROM rate_limits")).toHaveLength(1);
  });
});

describe("waitText", () => {
  it("speaks in minutes and hours, rounding up", () => {
    expect(waitText(1)).toBe("a minute");
    expect(waitText(80)).toBe("a minute");
    expect(waitText(300)).toBe("5 minutes");
    expect(waitText(3500)).toBe("59 minutes");
    expect(waitText(3600)).toBe("an hour");
    expect(waitText(3601)).toBe("2 hours");
    expect(waitText(5400)).toBe("2 hours");
    expect(waitText(86_400)).toBe("24 hours");
  });
});

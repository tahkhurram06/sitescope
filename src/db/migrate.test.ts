import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrations as real } from "./migrations";
import { openDb, type Db } from "./db";

/**
 * Migrations through the real `pg` driver over the Postgres protocol (PGlite
 * stands in for the server), plus transactions on PGlite directly.
 */
let backend: PGlite;
let server: PGLiteSocketServer;
let url: string;
const open: Db[] = [];

beforeAll(async () => {
  backend = await PGlite.create();
  server = new PGLiteSocketServer({ db: backend, port: 0, host: "127.0.0.1", maxConnections: 8 });
  await server.start();
  url = `postgres://postgres:postgres@${server.getServerConn()}/postgres?sslmode=disable`;
});

afterAll(async () => {
  await Promise.all(open.map((db) => db.close().catch(() => undefined)));
  await server?.stop();
  await backend?.close();
});

async function connect(migrations = real) {
  const db = await openDb({ url, migrations });
  open.push(db);
  return db;
}

const tables = async (db: Db) =>
  (await db.query<{ table_name: string }>("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'")).map((t) => t.table_name);
const applied = async (db: Db) => (await db.query<{ id: number }>("SELECT id FROM schema_migrations ORDER BY id")).map((r) => r.id);

describe("migrate", () => {
  it("leaves the database exactly as it was when a step fails, even after earlier steps worked", async () => {
    const bad = [
      { id: 1, sql: "CREATE TABLE first_table (x int)" },
      { id: 2, sql: "CREATE TABLE second_table (x int); THIS IS NOT SQL" },
    ];
    await expect(openDb({ url, migrations: bad })).rejects.toThrow();

    const db = await connect([]); // opens and applies nothing: just lets us look
    expect(await tables(db)).not.toContain("first_table");
    expect(await tables(db)).not.toContain("second_table");
    expect(await applied(db)).toEqual([]);
  });

  it("applies the real steps once and is a no-op the second time", async () => {
    const a = await connect();
    expect(await applied(a)).toEqual(real.map((m) => m.id));
    const b = await connect();
    expect(await applied(b)).toEqual(real.map((m) => m.id));
    expect(await tables(b)).toEqual(expect.arrayContaining(["audits", "rate_limits", "schema_migrations"]));
  });

  it("applies only the steps added since last time", async () => {
    const db = await connect([...real, { id: 900, sql: "CREATE TABLE added_later (x int)" }]);
    expect(await applied(db)).toEqual([...real.map((m) => m.id), 900]);
    expect(await tables(db)).toContain("added_later");
    // Opening again with the same list changes nothing and doesn't fail on the existing table.
    const again = await connect([...real, { id: 900, sql: "CREATE TABLE added_later (x int)" }]);
    expect(await applied(again)).toEqual([...real.map((m) => m.id), 900]);
  });

  it("copes with several servers starting at once on a brand-new database", async () => {
    const fresh = await PGlite.create();
    const freshServer = new PGLiteSocketServer({ db: fresh, port: 0, host: "127.0.0.1", maxConnections: 8 });
    await freshServer.start();
    const freshUrl = `postgres://postgres:postgres@${freshServer.getServerConn()}/postgres?sslmode=disable`;
    try {
      const dbs = await Promise.all(Array.from({ length: 5 }, () => openDb({ url: freshUrl })));
      try {
        expect(dbs).toHaveLength(5);
        expect(await applied(dbs[0])).toEqual(real.map((m) => m.id)); // each recorded once, not five times
      } finally {
        await Promise.all(dbs.map((db) => db.close()));
      }
    } finally {
      await freshServer.stop();
      await fresh.close();
    }
  });
});

describe("transaction", () => {
  const drivers: [string, () => Promise<Db>][] = [
    ["pg over the wire", () => connect()],
    ["PGlite", async () => {
      const db = await openDb();
      open.push(db);
      return db;
    }],
  ];

  describe.each(drivers)("%s", (_name, make) => {
    it("keeps the changes when the work finishes", async () => {
      const db = await make();
      await db.exec("CREATE TABLE IF NOT EXISTS tx_kept (x int)");
      const result = await db.transaction(async (tx) => {
        await tx.query("INSERT INTO tx_kept VALUES ($1)", [1]);
        return "done";
      });
      expect(result).toBe("done");
      expect(await db.query("SELECT x FROM tx_kept")).toEqual([{ x: 1 }]);
    });

    it("undoes everything if the work throws, and passes the error on", async () => {
      const db = await make();
      await db.exec("CREATE TABLE IF NOT EXISTS tx_undone (x int)");
      await expect(
        db.transaction(async (tx) => {
          await tx.query("INSERT INTO tx_undone VALUES (1)");
          throw new Error("boom");
        }),
      ).rejects.toThrow("boom");
      expect(await db.query("SELECT x FROM tx_undone")).toEqual([]);
    });

    it("stays usable after a failed transaction", async () => {
      const db = await make();
      await expect(db.transaction(async (tx) => void (await tx.query("SELECT * FROM no_such_table")))).rejects.toThrow();
      expect(await db.query("SELECT 1 AS one")).toEqual([{ one: 1 }]);
    });
  });
});

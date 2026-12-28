import { mkdir } from "node:fs/promises";
import { migrations as allMigrations } from "./migrations";

/**
 * The only thing the app needs from a database: run SQL, get rows back.
 * Locally that's PGlite (a real Postgres running inside Node, nothing to
 * install). In production it's a hosted Postgres reached through DATABASE_URL.
 * Both speak the same SQL.
 */
export interface Db {
  query<T extends object = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Runs several statements at once. No parameters. */
  exec(sql: string): Promise<void>;
  /** Runs several steps as one: all of them happen, or none do. */
  transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/** What's available inside a transaction. */
export type Tx = Pick<Db, "query" | "exec">;

export interface Migration {
  id: number;
  sql: string;
}

export interface OpenOptions {
  /** A Postgres connection string. Takes priority. */
  url?: string;
  /** Where PGlite keeps its files. Leave out for an in-memory database (tests). */
  dataDir?: string;
  /** The steps to apply. Only tests change this. */
  migrations?: Migration[];
}

export async function openDb(options: OpenOptions = {}): Promise<Db> {
  const db = options.url ? await openPostgres(options.url) : await openPglite(options.dataDir);
  try {
    await migrate(db, options.migrations);
  } catch (error) {
    // Don't leave connections open behind a start that failed.
    await db.close().catch(() => undefined);
    throw error;
  }
  return db;
}

async function openPostgres(url: string): Promise<Db> {
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: url, max: 5 });
  return {
    query: async <T extends object>(sql: string, params?: unknown[]) =>
      (await pool.query(sql, params)).rows as T[],
    exec: async (sql) => {
      await pool.query(sql);
    },
    transaction: async (work) => {
      // A transaction has to stay on one connection, so it borrows one from the pool.
      const client = await pool.connect();
      let broken = false;
      try {
        await client.query("BEGIN");
        const result = await work({
          query: async <T extends object>(sql: string, params?: unknown[]) =>
            (await client.query(sql, params)).rows as T[],
          exec: async (sql) => {
            await client.query(sql);
          },
        });
        await client.query("COMMIT");
        return result;
      } catch (error) {
        try {
          await client.query("ROLLBACK");
        } catch {
          broken = true; // the connection is unusable: throw it away rather than reuse it
        }
        throw error;
      } finally {
        client.release(broken);
      }
    },
    close: () => pool.end(),
  };
}

async function openPglite(dataDir?: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  // PGlite makes its own folder but not the folders above it.
  if (dataDir) await mkdir(dataDir, { recursive: true });
  const pg = new PGlite(dataDir);
  await pg.waitReady;
  return {
    query: async <T extends object>(sql: string, params?: unknown[]) =>
      (await pg.query<T>(sql, params)).rows,
    exec: async (sql) => {
      await pg.exec(sql);
    },
    transaction: (work) =>
      pg.transaction((tx) =>
        work({
          query: async <T extends object>(sql: string, params?: unknown[]) => (await tx.query<T>(sql, params)).rows,
          exec: async (sql) => {
            await tx.exec(sql);
          },
        }),
      ),
    close: () => pg.close(),
  };
}

/** Any number will do, as long as nothing else in this database uses it. It stands for "SiteScope is migrating". */
const MIGRATION_LOCK = 727_274_001;

/**
 * Applies any migration that hasn't run yet, in order. Safe to call on every
 * start, including by several servers at once: they take turns (the advisory
 * lock lasts until the transaction ends), and whoever goes second finds the
 * work already done. Everything happens in one transaction, so a failure
 * leaves the database exactly as it was.
 *
 * Because of that transaction, a migration can't use statements Postgres
 * refuses inside one, such as CREATE INDEX CONCURRENTLY.
 */
export async function migrate(db: Db, migrations: Migration[] = allMigrations): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock($1)", [MIGRATION_LOCK]);
    await tx.exec(
      "CREATE TABLE IF NOT EXISTS schema_migrations (id integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
    );
    const done = new Set((await tx.query<{ id: number }>("SELECT id FROM schema_migrations")).map((r) => r.id));
    for (const migration of migrations) {
      if (done.has(migration.id)) continue;
      await tx.exec(migration.sql);
      await tx.query("INSERT INTO schema_migrations (id) VALUES ($1)", [migration.id]);
    }
  });
}

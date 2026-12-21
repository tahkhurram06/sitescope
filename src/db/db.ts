import { mkdir } from "node:fs/promises";
import { migrations } from "./migrations";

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
  close(): Promise<void>;
}

export interface OpenOptions {
  /** A Postgres connection string. Takes priority. */
  url?: string;
  /** Where PGlite keeps its files. Leave out for an in-memory database (tests). */
  dataDir?: string;
}

export async function openDb(options: OpenOptions = {}): Promise<Db> {
  const db = options.url ? await openPostgres(options.url) : await openPglite(options.dataDir);
  await migrate(db);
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
    close: () => pg.close(),
  };
}

/** Applies any migration that hasn't run yet, in order. Safe to call every start. */
export async function migrate(db: Db): Promise<void> {
  await db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (id integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
  const done = new Set((await db.query<{ id: number }>("SELECT id FROM schema_migrations")).map((r) => r.id));
  for (const migration of migrations) {
    if (done.has(migration.id)) continue;
    await db.exec(migration.sql);
    await db.query("INSERT INTO schema_migrations (id) VALUES ($1)", [migration.id]);
  }
}

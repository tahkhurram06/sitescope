import { openDb, type Db } from "./db";

export * from "./audits";
export { openDb, migrate, type Db, type Migration, type Tx } from "./db";

const globalForDb = globalThis as unknown as { __sitescopeDb?: Promise<Db> };

/**
 * The app's one shared connection. With DATABASE_URL set it talks to that
 * Postgres; without it, it keeps a PGlite database in ./.data so local
 * development needs no setup.
 */
export function getDb(): Promise<Db> {
  // Kept on globalThis so Next's dev reloads don't open a second database.
  globalForDb.__sitescopeDb ??= openDb({
    url: process.env.DATABASE_URL || undefined,
    dataDir: process.env.DATABASE_URL ? undefined : (process.env.SITESCOPE_DATA_DIR ?? ".data/pglite"),
  }).catch((error: unknown) => {
    // Don't remember a failure, or one bad start would break every later request.
    globalForDb.__sitescopeDb = undefined;
    throw error;
  });
  return globalForDb.__sitescopeDb;
}

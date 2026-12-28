import { checkDatabase } from "./service/health";
import { describeTarget, explainError, secretsIn } from "./db/check";
import { openDb } from "./db";

/**
 * `npm run db:check`: tries the database in DATABASE_URL, creates the tables
 * if they aren't there yet, and proves the account can write. It shows the host
 * but never the connection string or the password. Safe to run any number of times.
 */
class RollBack extends Error {}

async function main(): Promise<number> {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    console.error(
      "DATABASE_URL isn't set, so there's nothing to check.\n" +
        "Put it in .env.local (a line like DATABASE_URL=postgres://...), or set it for this one command.",
    );
    return 2;
  }
  const target = describeTarget(url);
  if (!target) {
    console.error(
      "DATABASE_URL isn't a valid Postgres connection string. It should look like postgres://user:password@host/database.\n" +
        "If the password has special characters (@ : / ? #), they must be percent-encoded, e.g. @ becomes %40.",
    );
    return 2;
  }

  console.log(`Connecting to ${target.host} ...`);
  if (!target.local && !target.encrypted) {
    console.log("Warning: this isn't a local database and the connection string doesn't ask for encryption. Add ?sslmode=require to the end.");
  }

  try {
    const db = await openDb({ url }); // also creates or updates the tables
    try {
      const [{ server_version }] = await db.query<{ server_version: string }>("SHOW server_version");
      const ids = (await db.query<{ id: number }>("SELECT id FROM schema_migrations ORDER BY id")).map((r) => r.id);
      console.log(`Connected. Postgres ${server_version}.`);
      console.log(`Tables are up to date (steps applied: ${ids.join(", ")}).`);

      // Prove this account can write, without leaving anything behind.
      try {
        await db.transaction(async (tx) => {
          await tx.query("INSERT INTO rate_limits (key, window_start, count) VALUES ('db-check', now(), 1)");
          throw new RollBack();
        });
      } catch (error) {
        if (!(error instanceof RollBack)) throw error;
      }
      console.log("Writing works (the test row was undone).");

      if (!(await checkDatabase(db))) throw new Error("The health check failed after connecting.");
      console.log("\nThe database is ready. Use this same connection string as DATABASE_URL on your host.");
      return 0;
    } finally {
      await db.close();
    }
  } catch (error) {
    console.error(`\nCouldn't use that database.\n  ${explainError(error, secretsIn(url))}`);
    return 1;
  }
}

main().then((code) => {
  process.exitCode = code;
});

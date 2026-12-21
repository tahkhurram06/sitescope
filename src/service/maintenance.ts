import type { Db } from "@/db";

/**
 * Housekeeping, so the database doesn't grow forever and old visitor
 * counters don't pile up. Finished audits are kept for `retentionDays`
 * (their share links and badges stop working after that); audits stuck
 * unfinished for a day are junk and go too.
 */
export async function purge(db: Db, retentionDays: number): Promise<{ audits: number; counters: number }> {
  const audits = await db.query(
    `DELETE FROM audits
     WHERE (finished_at IS NOT NULL AND finished_at < now() - ($1 * interval '1 day'))
        OR (finished_at IS NULL AND created_at < now() - interval '1 day')
     RETURNING id`,
    [retentionDays],
  );
  const counters = await db.query(
    "DELETE FROM rate_limits WHERE window_start < now() - interval '2 days' RETURNING key",
  );
  return { audits: audits.length, counters: counters.length };
}

import type { Db } from "@/db";

export interface Limit {
  /** How many actions are allowed in one window. */
  max: number;
  windowSec: number;
}

export interface HitResult {
  allowed: boolean;
  /** How many actions this key has made in the current window, this one included. */
  count: number;
  /** When it's denied: how long until the window rolls over. */
  retryAfterSec: number;
}

/**
 * Counts one action against a key and says whether it's still within the
 * limit. The count lives in the database, so every server instance shares
 * it, and the update is a single atomic statement, so two requests at once
 * can't both slip under. Windows are fixed (not sliding), so someone can
 * use two allowances back to back across a boundary; that's accepted.
 */
export async function hit(db: Db, key: string, limit: Limit, nowMs: number = Date.now()): Promise<HitResult> {
  const rows = await db.query<{ count: number | string; window_start: Date | string }>(
    `INSERT INTO rate_limits (key, window_start, count)
     VALUES ($1, to_timestamp(floor($3::double precision / 1000 / $2::double precision) * $2::double precision), 1)
     ON CONFLICT (key, window_start) DO UPDATE SET count = rate_limits.count + 1
     RETURNING count, window_start`,
    [key, limit.windowSec, nowMs],
  );
  const count = Number(rows[0].count);
  const windowEnd = new Date(rows[0].window_start).getTime() + limit.windowSec * 1000;
  return {
    allowed: count <= limit.max,
    count,
    retryAfterSec: Math.max(1, Math.ceil((windowEnd - nowMs) / 1000)),
  };
}

/** "5 minutes", "2 hours": how long to wait, for a message a visitor will read. */
export function waitText(seconds: number): string {
  if (seconds < 90) return "a minute";
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `${minutes} minutes`;
  const hours = Math.ceil(minutes / 60);
  return hours === 1 ? "an hour" : `${hours} hours`;
}

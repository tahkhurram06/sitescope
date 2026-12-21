import type { Db } from "@/db";
import { AuditError, type PageSpeedRunner } from "@/engine";
import { hit } from "@/lib/rate-limit";

/**
 * Google's speed test has a daily quota shared by every visitor. This caps
 * how many we start per day, so a rush can't use it all up by lunchtime;
 * past the cap, audits still run, just without the speed score.
 */
export function budgeted(runner: PageSpeedRunner, db: Db, perDay: number): PageSpeedRunner {
  return async (url) => {
    const result = await hit(db, "psi:day", { max: perDay, windowSec: 86_400 });
    if (!result.allowed) {
      throw new AuditError("unreachable", "The speed test has reached its limit for today. Everything else was still checked.");
    }
    return runner(url);
  };
}

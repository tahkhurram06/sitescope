import { after } from "next/server";
import { getDb } from "@/db";
import { audit, AuditError, createPageSpeedRunner, parsePageSpeed, type PageSpeedRunner } from "@/engine";
import { PAGESPEED_SAMPLE } from "@/engine/fixtures/pagespeed-sample";
import type { Deps } from "./audits";

/** Without a key Google refuses nearly everything, so say so instead of waiting for a refusal. */
const noKey: PageSpeedRunner = async () => {
  throw new AuditError("unreachable", "The speed test isn't set up on this server yet.");
};

/** For building the interface without a key: made-up speed numbers, only when asked for by name. */
const demo: PageSpeedRunner = async () => parsePageSpeed(PAGESPEED_SAMPLE, "mobile");

export async function getDeps(): Promise<Deps> {
  const key = process.env.PAGESPEED_API_KEY;
  const pagespeed =
    process.env.PAGESPEED_DEMO === "1" && process.env.NODE_ENV !== "production"
      ? demo
      : key
        ? createPageSpeedRunner({ apiKey: key })
        : noKey;
  return {
    db: await getDb(),
    run: (url) => audit(url, { pagespeed }),
    // after() keeps the work going once the response is sent, within the route's time limit.
    schedule: (task) => after(task),
  };
}

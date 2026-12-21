import {
  countActive, createAudit, failIfStale, findInProgress, findRecentDone, getAudit,
  markDone, markFailed, markRunning, type Db,
} from "@/db";
import { AuditError, parseTarget, type AuditReport } from "@/engine";
import type { Logger } from "@/lib/log";
import { hit, waitText, type Limit } from "@/lib/rate-limit";
import { purge } from "./maintenance";

export interface Limits {
  /** Every request to start an audit, even ones answered from the cache. Stops spamming. */
  attempts: Limit;
  /** New audits per visitor. */
  perVisitorHour: Limit;
  perVisitorDay: Limit;
  /** New audits of one website, from anyone, so SiteScope can't be used to hammer a site. */
  perHost: Limit;
}

export const defaultLimits: Limits = {
  attempts: { max: 30, windowSec: 60 },
  perVisitorHour: { max: 10, windowSec: 3600 },
  perVisitorDay: { max: 30, windowSec: 86_400 },
  perHost: { max: 20, windowSec: 3600 },
};

/** Everything the service needs from outside, so tests can swap it. */
/** About one audit in fifty also deletes expired reports and old counters. */
const MAINTENANCE_CHANCE = 0.02;

export interface Deps {
  db: Db;
  /** Does the actual audit of one address. */
  run: (url: string) => Promise<AuditReport>;
  /** Keeps a job going after the response has been sent. */
  schedule: (task: () => Promise<void>) => void;
  /** How long a finished audit of the same address is reused. */
  cacheMs?: number;
  /** The most audits allowed at once. */
  maxActive?: number;
  limits?: Limits;
  /** An audit that runs longer than this is stopped and marked failed. */
  jobTimeoutMs?: number;
  /** How long finished audits are kept. */
  retentionDays?: number;
  /** Where events go. Left out, nothing is logged. */
  log?: Logger;
  /** A number from 0 up to 1. Decides when cleanup runs. Only tests change this. */
  random?: () => number;
}

export interface Reply {
  status: number;
  body: Record<string, unknown>;
  headers?: Record<string, string>;
}

const fail = (status: number, code: string, message: string, headers?: Record<string, string>): Reply => ({
  status,
  body: { error: { code, message } },
  headers,
});

const ID = /^[A-Za-z0-9_-]{12}$/;
const MAX_BODY = 4096;

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new AuditError("timeout", "The audit took too long. Please try again.")), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/** Runs one queued audit and records how it went. Never throws. */
export async function runJob(deps: Deps, id: string, url: string, host = ""): Promise<void> {
  const started = Date.now();
  try {
    await markRunning(deps.db, id);
    const report = await withTimeout(deps.run(url), deps.jobTimeoutMs ?? 50_000);
    await markDone(deps.db, id, report);
    deps.log?.("audit.finished", {
      id,
      host,
      ms: Date.now() - started,
      overall: report.scores.overall,
      speedTest: report.pagespeed ? "ok" : (report.pagespeedError ?? "off"),
      failedChecks: report.failedChecks.length,
    });
  } catch (error) {
    const known = error instanceof AuditError;
    const message = known ? error.message : "Something went wrong while auditing that site. Please try again.";
    deps.log?.("audit.failed", { id, host, ms: Date.now() - started, code: known ? error.code : "internal" });
    try {
      await markFailed(deps.db, id, message);
    } catch {
      // The database is the thing that broke; nothing more we can do.
    }
  }
}

/**
 * POST /api/audits: start an audit, or hand back a recent one.
 * `client` is the hashed visitor id from clientId().
 */
export async function submit(deps: Deps, request: Request, client = "unknown"): Promise<Reply> {
  const { cacheMs = 3_600_000, maxActive = 5, limits = defaultLimits } = deps;

  const denied = async (key: string, limit: Limit, what: string): Promise<Reply | null> => {
    const result = await hit(deps.db, key, limit);
    if (result.allowed) return null;
    deps.log?.("rate.limited", { what });
    return fail(
      429,
      "rate-limited",
      `That's a lot of audits. Please try again in ${waitText(result.retryAfterSec)}.`,
      { "retry-after": String(result.retryAfterSec) },
    );
  };

  const tooMany = await denied(`attempt:${client}`, limits.attempts, "attempts");
  if (tooMany) return tooMany;

  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return fail(400, "invalid-request", "That request couldn't be read.");
  }
  if (raw.length > MAX_BODY) return fail(413, "invalid-request", "That request is too large.");

  let input: unknown;
  try {
    input = (JSON.parse(raw) as { url?: unknown }).url;
  } catch {
    return fail(400, "invalid-request", "Send a JSON body like {\"url\": \"example.com\"}.");
  }
  if (typeof input !== "string") return fail(400, "invalid-url", "Enter a website address, like example.com.");

  let target: URL;
  try {
    target = parseTarget(input);
  } catch (error) {
    if (error instanceof AuditError) return fail(400, error.code, error.message);
    throw error;
  }
  const url = target.href;

  // The same address, audited recently or right now: reuse it. This costs nothing, so it isn't limited.
  const recent = await findRecentDone(deps.db, url, cacheMs);
  if (recent) return { status: 200, body: { id: recent, status: "done", cached: true } };
  const running = await findInProgress(deps.db, url);
  if (running) return { status: 202, body: { id: running, status: "running", cached: false } };

  // From here on it's a new audit, so it counts.
  const limited =
    (await denied(`new-h:${client}`, limits.perVisitorHour, "visitor-hour")) ??
    (await denied(`new-d:${client}`, limits.perVisitorDay, "visitor-day")) ??
    (await denied(`host-h:${target.hostname}`, limits.perHost, "host-hour"));
  if (limited) return limited;

  if ((await countActive(deps.db)) >= maxActive) {
    deps.log?.("audit.busy", {});
    return fail(503, "busy", "SiteScope is busy right now. Try again in a minute.", { "retry-after": "60" });
  }

  const id = await createAudit(deps.db, { url, host: target.hostname, ipHash: client });
  deps.log?.("audit.queued", { id, host: target.hostname });
  deps.schedule(() => runJob(deps, id, url, target.hostname));

  // Now and then, tidy up. A small chance per audit spreads the work out with no scheduler.
  if ((deps.random ?? Math.random)() < MAINTENANCE_CHANCE) {
    deps.schedule(async () => {
      try {
        const removed = await purge(deps.db, deps.retentionDays ?? 90);
        deps.log?.("maintenance.purged", removed);
      } catch {
        // Tidying up is optional; try again next time.
      }
    });
  }
  return { status: 202, body: { id, status: "queued", cached: false } };
}

/** GET /api/audits/:id: where an audit has got to, and the report when it's done. */
export async function lookup(deps: Deps, id: string): Promise<Reply> {
  if (!ID.test(id)) return fail(404, "not-found", "We couldn't find that audit.");
  await failIfStale(deps.db, id);
  const record = await getAudit(deps.db, id);
  if (!record) return fail(404, "not-found", "We couldn't find that audit.");
  return {
    status: 200,
    body: {
      id: record.id,
      url: record.url,
      status: record.status,
      error: record.error,
      createdAt: record.createdAt,
      finishedAt: record.finishedAt,
      report: record.status === "done" ? record.report : null,
    },
  };
}

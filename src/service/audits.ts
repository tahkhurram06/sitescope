import {
  countActive, createAudit, failIfStale, findInProgress, findRecentDone, getAudit,
  markDone, markFailed, markRunning, type Db,
} from "@/db";
import { AuditError, parseTarget, type AuditReport } from "@/engine";

/** Everything the service needs from outside, so tests can swap it. */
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
}

export interface Reply {
  status: number;
  body: Record<string, unknown>;
}

const fail = (status: number, code: string, message: string): Reply => ({
  status,
  body: { error: { code, message } },
});

const ID = /^[A-Za-z0-9_-]{12}$/;
const MAX_BODY = 4096;

/** Runs one queued audit and records how it went. Never throws. */
export async function runJob(deps: Deps, id: string, url: string): Promise<void> {
  try {
    await markRunning(deps.db, id);
    const report = await deps.run(url);
    await markDone(deps.db, id, report);
  } catch (error) {
    const message =
      error instanceof AuditError ? error.message : "Something went wrong while auditing that site. Please try again.";
    try {
      await markFailed(deps.db, id, message);
    } catch {
      // The database is the thing that broke; nothing more we can do.
    }
  }
}

/** POST /api/audits: start an audit, or hand back a recent one. */
export async function submit(deps: Deps, request: Request): Promise<Reply> {
  const { cacheMs = 3_600_000, maxActive = 5 } = deps;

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

  // The same address, audited recently or right now: reuse it.
  const recent = await findRecentDone(deps.db, url, cacheMs);
  if (recent) return { status: 200, body: { id: recent, status: "done", cached: true } };
  const running = await findInProgress(deps.db, url);
  if (running) return { status: 202, body: { id: running, status: "running", cached: false } };

  if ((await countActive(deps.db)) >= maxActive) {
    return fail(503, "busy", "SiteScope is busy right now. Try again in a minute.");
  }

  const id = await createAudit(deps.db, { url, host: target.hostname });
  deps.schedule(() => runJob(deps, id, url));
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

import { randomBytes } from "node:crypto";
import type { AuditReport, Scores } from "@/engine";
import type { Db } from "./db";

export type AuditStatus = "queued" | "running" | "done" | "failed";

export interface AuditRecord {
  id: string;
  url: string;
  host: string;
  status: AuditStatus;
  scores: Scores | null;
  report: AuditReport | null;
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
}

interface Row {
  id: string;
  url: string;
  host: string;
  status: AuditStatus;
  scores: Scores | null;
  report: AuditReport | null;
  error: string | null;
  created_at: Date | string;
  finished_at: Date | string | null;
}

const iso = (d: Date | string) => new Date(d).toISOString();

const toRecord = (row: Row): AuditRecord => ({
  id: row.id,
  url: row.url,
  host: row.host,
  status: row.status,
  scores: row.scores,
  report: row.report,
  error: row.error,
  createdAt: iso(row.created_at),
  finishedAt: row.finished_at ? iso(row.finished_at) : null,
});

/** Short, unguessable and safe in a web address, e.g. "k3Jx9aQ2mZpL". */
export function newId(): string {
  return randomBytes(9).toString("base64url");
}

export async function createAudit(
  db: Db,
  input: { url: string; host: string; ipHash?: string },
): Promise<string> {
  const id = newId();
  await db.query("INSERT INTO audits (id, url, host, status, ip_hash) VALUES ($1, $2, $3, 'queued', $4)", [
    id,
    input.url,
    input.host,
    input.ipHash ?? null,
  ]);
  return id;
}

export async function getAudit(db: Db, id: string): Promise<AuditRecord | null> {
  const rows = await db.query<Row>("SELECT * FROM audits WHERE id = $1", [id]);
  return rows[0] ? toRecord(rows[0]) : null;
}

/** A finished audit of the same address from the last `maxAgeMs`, if there is one. */
export async function findRecentDone(db: Db, url: string, maxAgeMs: number): Promise<string | null> {
  const rows = await db.query<{ id: string }>(
    `SELECT id FROM audits
     WHERE url = $1 AND status = 'done' AND finished_at > now() - ($2 * interval '1 millisecond')
     ORDER BY finished_at DESC LIMIT 1`,
    [url, maxAgeMs],
  );
  return rows[0]?.id ?? null;
}

/** An audit of the same address that's already waiting or running, so a double click doesn't run twice. */
export async function findInProgress(db: Db, url: string): Promise<string | null> {
  const rows = await db.query<{ id: string }>(
    `SELECT id FROM audits
     WHERE url = $1 AND status IN ('queued', 'running') AND created_at > now() - interval '5 minutes'
     ORDER BY created_at DESC LIMIT 1`,
    [url],
  );
  return rows[0]?.id ?? null;
}

export async function countActive(db: Db): Promise<number> {
  const rows = await db.query<{ n: string | number }>(
    "SELECT count(*) AS n FROM audits WHERE status IN ('queued', 'running') AND created_at > now() - interval '5 minutes'",
  );
  return Number(rows[0]?.n ?? 0);
}

export async function markRunning(db: Db, id: string): Promise<void> {
  await db.query("UPDATE audits SET status = 'running', started_at = now() WHERE id = $1 AND status = 'queued'", [id]);
}

export async function markDone(db: Db, id: string, report: AuditReport): Promise<void> {
  await db.query(
    "UPDATE audits SET status = 'done', scores = $2, report = $3, finished_at = now() WHERE id = $1",
    [id, JSON.stringify(report.scores), JSON.stringify(report)],
  );
}

export async function markFailed(db: Db, id: string, message: string): Promise<void> {
  await db.query("UPDATE audits SET status = 'failed', error = $2, finished_at = now() WHERE id = $1", [id, message]);
}

/**
 * If the server stopped partway through an audit, nothing would ever finish
 * it. Anything still waiting after 5 minutes is marked failed so the visitor
 * isn't left watching a spinner.
 */
export async function failIfStale(db: Db, id: string): Promise<void> {
  await db.query(
    `UPDATE audits SET status = 'failed', error = 'The audit took too long and was stopped. Please try again.', finished_at = now()
     WHERE id = $1 AND status IN ('queued', 'running') AND created_at < now() - interval '5 minutes'`,
    [id],
  );
}

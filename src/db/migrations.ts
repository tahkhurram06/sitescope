/**
 * The database's shape, one step at a time. Never edit a step that has been
 * released: add a new one. They live in code, not .sql files, so they're
 * bundled with the app and the Docker image needs nothing extra.
 */
export const migrations: { id: number; sql: string }[] = [
  {
    id: 1,
    sql: `
      CREATE TABLE audits (
        id          text PRIMARY KEY,
        url         text NOT NULL,
        host        text NOT NULL,
        status      text NOT NULL CHECK (status IN ('queued', 'running', 'done', 'failed')),
        scores      jsonb,
        report      jsonb,
        error       text,
        created_at  timestamptz NOT NULL DEFAULT now(),
        started_at  timestamptz,
        finished_at timestamptz
      );
      CREATE INDEX audits_url_recent ON audits (url, created_at DESC);
      CREATE INDEX audits_status ON audits (status);
    `,
  },
  {
    id: 2,
    sql: `
      ALTER TABLE audits ADD COLUMN ip_hash text;

      -- One row per visitor-or-host, per time window, counting what they did.
      CREATE TABLE rate_limits (
        key          text NOT NULL,
        window_start timestamptz NOT NULL,
        count        integer NOT NULL,
        PRIMARY KEY (key, window_start)
      );
    `,
  },
];

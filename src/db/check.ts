/** Helpers for `npm run db:check`, kept apart from the script so they can be tested. */

export interface Target {
  /** Just the host (and port), safe to show. Never the user name or password. */
  host: string;
  /** Anything outside this computer should be reached over an encrypted connection. */
  local: boolean;
  /** The connection string asks for an encrypted connection. */
  encrypted: boolean;
}

/** Reads a connection string without ever returning its secret parts. */
export function describeTarget(url: string): Target | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (!/^postgres(ql)?:$/.test(parsed.protocol) || !parsed.hostname) return null;
  const mode = parsed.searchParams.get("sslmode");
  return {
    host: parsed.host,
    local: ["localhost", "127.0.0.1", "[::1]", "::1"].includes(parsed.hostname),
    encrypted: !!mode && mode !== "disable" && mode !== "allow" && mode !== "prefer" ? true : parsed.searchParams.get("ssl") === "true",
  };
}

const HINTS: Record<string, string> = {
  ENOTFOUND: "The host name doesn't exist. Check the host part of the connection string for a typo.",
  EAI_AGAIN: "The host name couldn't be looked up right now. Check your internet connection and try again.",
  ECONNREFUSED: "Nothing is accepting connections at that host and port. Check the port, and that the database is running.",
  ETIMEDOUT: "The connection timed out. The database may be paused (free plans pause when idle) or blocked by a firewall.",
  ECONNRESET: "The connection was cut off. If the database requires encryption, add ?sslmode=require to the end of the connection string.",
  "28P01": "The password was rejected. Copy the connection string again from your database provider.",
  "28000": "The database refused this user. Check the user name in the connection string.",
  "3D000": "That database name doesn't exist. Check the last part of the connection string, after the host.",
  "57P03": "The database is starting up. Wait a few seconds and try again.",
  "42501": "This user isn't allowed to create tables. Use the owner or default account your provider gives you.",
};

/** Turns a connection failure into a sentence a person can act on. */
export function explainError(error: unknown, secrets: string[] = []): string {
  const code = typeof (error as { code?: unknown })?.code === "string" ? (error as { code: string }).code : "";
  const raw = error instanceof Error ? error.message : String(error);
  const message = scrub(raw, secrets).slice(0, 300);
  const hint = HINTS[code] ?? (/SSL|TLS|encryption/i.test(message) ? "The server wants an encrypted connection: add ?sslmode=require to the end of the connection string." : "");
  return [hint, `Technical detail: ${code ? `${code}: ` : ""}${message}`].filter(Boolean).join("\n  ");
}

/** Removes anything secret from text before it's printed. */
export function scrub(text: string, secrets: string[]): string {
  let out = text;
  for (const secret of secrets) if (secret.length >= 4) out = out.split(secret).join("[hidden]");
  return out;
}

/** The secret parts of a connection string: the whole thing, and the password. */
export function secretsIn(url: string): string[] {
  const secrets = [url];
  try {
    const parsed = new URL(url);
    if (parsed.password) secrets.push(parsed.password, decodeURIComponent(parsed.password));
  } catch {
    // Not parseable, so the whole string is all we can hide.
  }
  return secrets;
}

import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { networkKey } from "@/engine/ip";

interface Options {
  /**
   * How many proxies sit in front of the app and add to X-Forwarded-For.
   * The visitor's address is the entry that many places from the end, because
   * anything before it was written by the visitor and can't be trusted.
   * Vercel and most single load balancers: 1.
   */
  hops?: number;
  /** Mixed into the hash so stored values can't be reversed by trying every address. */
  secret?: string;
}

/** Removes a port and any brackets: "1.2.3.4:5678" and "[::1]:80" become the bare address. */
function bare(value: string): string {
  const v = value.trim();
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(v);
  if (bracketed) return bracketed[1];
  const withPort = /^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/.exec(v);
  return withPort ? withPort[1] : v;
}

/**
 * Who is asking, as an opaque id. The address is reduced to its network,
 * then hashed with a secret, so the database never holds anyone's IP.
 * Returns "unknown" when there's no usable address (everyone without one
 * shares a single allowance, which fails safe).
 */
export function clientId(
  headers: { get(name: string): string | null },
  { hops = Number(process.env.TRUSTED_PROXY_HOPS ?? 1), secret = process.env.RATE_LIMIT_SECRET ?? "sitescope" }: Options = {},
): string {
  const forwarded = (headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  const count = Number.isInteger(hops) && hops >= 1 ? hops : 1;
  const candidate = forwarded.length >= count ? forwarded[forwarded.length - count] : headers.get("x-real-ip");

  const address = candidate ? bare(candidate) : "";
  const key = isIP(address) ? networkKey(address) : null;
  if (!key) return "unknown";
  return createHmac("sha256", secret).update(key).digest("hex").slice(0, 24);
}

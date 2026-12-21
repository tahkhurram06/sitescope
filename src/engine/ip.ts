import { isIP } from "node:net";

/**
 * Which addresses SiteScope may connect to. Anything private, internal,
 * reserved or otherwise not on the public internet is refused, so a visitor
 * can't point the audit at our own network or a cloud metadata service.
 *
 * Every address is turned into one 128-bit number (IPv4 in its IPv6 "mapped"
 * form), so one range check covers both.
 */

const V4_BLOCKED = [
  "0.0.0.0/8", // "this network"
  "10.0.0.0/8", // private
  "100.64.0.0/10", // carrier-grade NAT
  "127.0.0.0/8", // loopback
  "169.254.0.0/16", // link-local, includes cloud metadata at 169.254.169.254
  "172.16.0.0/12", // private
  "192.0.0.0/24", // protocol assignments
  "192.0.2.0/24", // documentation
  "192.88.99.0/24", // 6to4 relay
  "192.168.0.0/16", // private
  "198.18.0.0/15", // benchmarking
  "198.51.100.0/24", // documentation
  "203.0.113.0/24", // documentation
  "224.0.0.0/4", // multicast
  "240.0.0.0/4", // reserved, includes the broadcast address
];

/** Of IPv6, only global addresses (2000::/3) are allowed, minus these. */
const V6_GLOBAL = "2000::/3";
const V6_BLOCKED = [
  "2001::/23", // protocol assignments, includes Teredo
  "2001:db8::/32", // documentation
  "2002::/16", // 6to4, which embeds an IPv4 address
  "3fff::/20", // documentation
];

const MAPPED_PREFIX = 0xffffn;

function parseV4(text: string): number | null {
  const parts = text.split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const value = Number(part);
    if (value > 255) return null;
    n = n * 256 + value;
  }
  return n;
}

function parseV6(ip: string): bigint | null {
  let text = ip;
  // A dotted IPv4 tail, as in ::ffff:127.0.0.1, becomes two hex groups.
  const lastColon = text.lastIndexOf(":");
  const tail = text.slice(lastColon + 1);
  if (tail.includes(".")) {
    const v4 = parseV4(tail);
    if (v4 === null) return null;
    text = `${text.slice(0, lastColon + 1)}${(v4 >>> 16).toString(16)}:${(v4 & 0xffff).toString(16)}`;
  }
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const gap = 8 - head.length - rest.length;
  if (halves.length === 2 ? gap < 1 : gap !== 0) return null;
  const groups = [...head, ...(halves.length === 2 ? Array(gap).fill("0") : []), ...rest];
  let n = 0n;
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/i.test(group)) return null;
    n = (n << 16n) | BigInt(parseInt(group, 16));
  }
  return n;
}

function toNumber(ip: string): bigint | null {
  if (ip.includes("%")) return null; // zone ids have no place here
  const kind = isIP(ip);
  if (kind === 4) {
    const v4 = parseV4(ip);
    return v4 === null ? null : (MAPPED_PREFIX << 32n) | BigInt(v4);
  }
  if (kind === 6) return parseV6(ip);
  return null;
}

type Range = { prefix: bigint; shift: bigint };

function range(cidr: string): Range {
  const [base, bits] = cidr.split("/");
  const n = toNumber(base);
  if (n === null) throw new Error(`bad range ${cidr}`);
  // IPv4 ranges live in the ::ffff:0:0/96 block.
  const length = Number(bits) + (isIP(base) === 4 ? 96 : 0);
  const shift = BigInt(128 - length);
  return { prefix: n >> shift, shift };
}

const inside = (n: bigint, r: Range) => n >> r.shift === r.prefix;

const v4Blocked = V4_BLOCKED.map(range);
const v6Global = range(V6_GLOBAL);
const v6Blocked = V6_BLOCKED.map(range);

/** True for an address on the public internet; false for anything else. */
export function isPublicIp(ip: string): boolean {
  const n = toNumber(ip);
  if (n === null) return false;
  if (n >> 32n === MAPPED_PREFIX) return !v4Blocked.some((r) => inside(n, r));
  if (!inside(n, v6Global)) return false;
  return !v6Blocked.some((r) => inside(n, r));
}

/**
 * A stable key for "the same visitor": an IPv4 address as it is, an IPv6
 * address reduced to its /64 (one home or office gets a whole /64, so
 * rotating inside it must not buy a fresh allowance). Null if it isn't an address.
 */
export function networkKey(ip: string): string | null {
  const n = toNumber(ip);
  if (n === null) return null;
  if (n >> 32n === MAPPED_PREFIX) {
    const v4 = Number(n & 0xffffffffn);
    return `v4:${[v4 >>> 24, (v4 >>> 16) & 255, (v4 >>> 8) & 255, v4 & 255].join(".")}`;
  }
  return `v6:${(n >> 64n).toString(16)}`;
}

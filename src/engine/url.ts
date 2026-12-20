import { isIP } from "node:net";
import { AuditError } from "./errors";
import { isPublicIp } from "./ip";

/** What SiteScope may connect to. Tests loosen it; nothing else should. */
export interface UrlPolicy {
  isAllowedAddress(ip: string): boolean;
  /** The ports that may be used, or null for any. */
  allowedPorts: readonly number[] | null;
}

export const publicPolicy: UrlPolicy = {
  isAllowedAddress: isPublicIp,
  allowedPorts: [80, 443],
};

const MAX_LENGTH = 2048;
const INTERNAL_NAME =
  /(^|\.)(localhost|local|internal|localdomain|lan|intranet|home\.arpa)$/;

const BLOCKED = "That address points to a private or internal network, so SiteScope won't connect to it.";

/**
 * Turns what a visitor typed into a web address we're willing to fetch, or
 * says why not. "example.com" becomes https://example.com/.
 */
export function parseTarget(input: string, policy: UrlPolicy = publicPolicy): URL {
  const text = input.trim();
  if (!text) {
    throw new AuditError("invalid-url", "Enter a website address, like example.com.");
  }
  if (text.length > MAX_LENGTH) {
    throw new AuditError("invalid-url", "That address is too long.");
  }

  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new AuditError("invalid-url", "That doesn't look like a website address.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new AuditError("invalid-url", "Only http and https addresses can be audited.");
  }
  if (url.username || url.password) {
    throw new AuditError("invalid-url", "Addresses with a username or password aren't supported.");
  }
  url.hash = "";

  if (url.port && policy.allowedPorts && !policy.allowedPorts.includes(Number(url.port))) {
    throw new AuditError("blocked", "Only the standard web ports (80 and 443) can be audited.");
  }

  // The URL parser has already turned forms like 2130706433, 0x7f.1 and
  // [::ffff:7f00:1] into plain addresses, so one check covers them all.
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  if (isIP(host)) {
    if (!policy.isAllowedAddress(host)) throw new AuditError("blocked", BLOCKED);
    return url;
  }
  if (!host.includes(".") || INTERNAL_NAME.test(host)) {
    throw new AuditError("blocked", BLOCKED);
  }
  return url;
}

const FALLBACK = "http://localhost:3000";

/**
 * The public address of this site, used to build absolute links for share
 * previews and the badge code. SITE_URL wins when set (do set it in
 * production). Otherwise it's read from the request, but only if it looks
 * like a real host name, since the Host header is something the visitor sends.
 */
export function originFrom(
  headers: { get(name: string): string | null },
  siteUrl: string | undefined = process.env.SITE_URL,
): string {
  if (siteUrl) {
    try {
      const url = new URL(siteUrl);
      if (url.protocol === "http:" || url.protocol === "https:") return url.origin;
    } catch {
      // fall through to the request
    }
  }
  const host = (headers.get("x-forwarded-host") ?? headers.get("host") ?? "").split(",")[0].trim();
  if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/i.test(host)) return FALLBACK;
  const local = /^(localhost|127\.0\.0\.1)(:|$)/i.test(host);
  const forwarded = (headers.get("x-forwarded-proto") ?? "").split(",")[0].trim();
  const proto = forwarded === "http" || forwarded === "https" ? forwarded : local ? "http" : "https";
  return `${proto}://${host}`;
}

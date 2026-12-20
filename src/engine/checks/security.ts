import type { Check } from "../types";
import { make } from "./helpers";

const C = "security" as const;

const https: Check = {
  id: "security.https",
  category: C,
  async run(ctx) {
    const id = "security.https";
    if (ctx.url.protocol !== "https:") {
      return [
        make(id, C, "high", "The site isn't served over HTTPS",
          "Without HTTPS, everything a visitor sends or reads can be seen or changed on the way, including passwords and forms. Browsers also show a \"Not secure\" warning, and Google ranks secure sites higher.",
          { fix: "Get a free certificate (most hosts offer one in a click, or use Let's Encrypt) and serve the whole site over https.", details: ctx.url.href }),
      ];
    }
    // Does the plain-http address send people to the secure one?
    let plain;
    try {
      plain = await ctx.fetch(`http://${ctx.url.host}/`, { maxBytes: 20_000 });
    } catch {
      return [make(id, C, "pass", "Served over HTTPS", "The site uses an encrypted connection.")];
    }
    if (!plain.url.startsWith("https:")) {
      return [
        make(id, C, "medium", "The http:// address doesn't redirect to https://",
          "Anyone who types the address without https, or follows an old link, lands on the unencrypted version.",
          { fix: "Redirect all http traffic to https (a permanent 301 redirect), usually a single setting at your host.", details: `http://${ctx.url.host}/ ended at ${plain.url}` }),
      ];
    }
    return [make(id, C, "pass", "Served over HTTPS, and http redirects to it", "The site uses an encrypted connection, and old http links are sent to it.")];
  },
};

const hsts: Check = {
  id: "security.hsts",
  category: C,
  run(ctx) {
    const id = "security.hsts";
    if (ctx.url.protocol !== "https:") return [];
    const value = ctx.page.headers["strict-transport-security"];
    if (!value) {
      return [
        make(id, C, "medium", "No HSTS header",
          "HSTS tells browsers to only ever use the secure version of your site. Without it, a visitor's first request can be intercepted and downgraded to plain http.",
          { fix: "Send the header Strict-Transport-Security: max-age=31536000; includeSubDomains. Check every subdomain supports https first." }),
      ];
    }
    const age = Number(/max-age=(\d+)/i.exec(value)?.[1] ?? 0);
    if (age < 15_552_000) {
      return [
        make(id, C, "low", "HSTS lasts less than 6 months",
          "A short HSTS lifetime means browsers forget to insist on https quite soon.",
          { fix: "Raise max-age to at least 15552000 (6 months); 31536000 (1 year) is the usual choice.", details: value }),
      ];
    }
    return [make(id, C, "pass", "HSTS is on", "Browsers are told to only use the secure version.", { details: value })];
  },
};

const csp: Check = {
  id: "security.csp",
  category: C,
  run(ctx) {
    const id = "security.csp";
    const value = ctx.page.headers["content-security-policy"];
    if (!value) {
      return [
        make(id, C, "medium", "No Content-Security-Policy",
          "A CSP limits which scripts and resources a page may load, which is the main defence against injected scripts (XSS) stealing data from your visitors.",
          { fix: "Start with a report-only policy (Content-Security-Policy-Report-Only), see what it would block, then enforce it." }),
      ];
    }
    const scripts = /(?:^|;)\s*(?:script-src|default-src)\s[^;]*/i.exec(value)?.[0] ?? "";
    if (/'unsafe-inline'|'unsafe-eval'/.test(scripts) && !/'nonce-|'strict-dynamic'/.test(scripts)) {
      return [
        make(id, C, "low", "The Content-Security-Policy allows unsafe scripts",
          "The policy permits inline or eval'd scripts, which is exactly what an injected script uses, so it protects much less than it looks.",
          { fix: "Move inline scripts to files, or give them a nonce, and remove 'unsafe-inline' and 'unsafe-eval'.", details: scripts.trim() }),
      ];
    }
    return [make(id, C, "pass", "Content-Security-Policy is set", "The page restricts what it may load.")];
  },
};

const framing: Check = {
  id: "security.framing",
  category: C,
  run(ctx) {
    const id = "security.framing";
    const xfo = ctx.page.headers["x-frame-options"];
    const csp = ctx.page.headers["content-security-policy"] ?? "";
    if (xfo || /frame-ancestors/i.test(csp)) {
      return [make(id, C, "pass", "Protected against being framed", "Other sites can't embed yours in a hidden frame to trick visitors into clicking.")];
    }
    return [
      make(id, C, "medium", "The site can be put inside another site's frame",
        "Another website can load yours invisibly inside its own page and trick visitors into clicking buttons on it (clickjacking).",
        { fix: "Send X-Frame-Options: DENY (or SAMEORIGIN), or a Content-Security-Policy with frame-ancestors 'self'." }),
    ];
  },
};

const nosniff: Check = {
  id: "security.nosniff",
  category: C,
  run(ctx) {
    const id = "security.nosniff";
    if ((ctx.page.headers["x-content-type-options"] ?? "").toLowerCase().includes("nosniff")) {
      return [make(id, C, "pass", "Browsers can't guess file types", "X-Content-Type-Options is set to nosniff.")];
    }
    return [
      make(id, C, "low", "Missing X-Content-Type-Options",
        "Without it, browsers may guess what an uploaded file is and run it as a script.",
        { fix: "Send the header X-Content-Type-Options: nosniff." }),
    ];
  },
};

const referrer: Check = {
  id: "security.referrer-policy",
  category: C,
  run(ctx) {
    const id = "security.referrer-policy";
    const header = ctx.page.headers["referrer-policy"];
    const meta = ctx.$('meta[name="referrer"]').attr("content");
    if (header || meta) return [make(id, C, "pass", "Referrer-Policy is set", "You control how much of your address is shared with other sites.", { details: header ?? meta })];
    return [
      make(id, C, "low", "No Referrer-Policy",
        "When visitors click a link to another site, the full address of the page they came from (which can contain private details) may be sent along.",
        { fix: "Send Referrer-Policy: strict-origin-when-cross-origin." }),
    ];
  },
};

const disclosure: Check = {
  id: "security.disclosure",
  category: C,
  run(ctx) {
    const id = "security.disclosure";
    const powered = ctx.page.headers["x-powered-by"];
    const server = ctx.page.headers["server"];
    const versioned = server && /\d+\.\d+/.test(server) ? server : undefined;
    const leaks = [powered && `X-Powered-By: ${powered}`, versioned && `Server: ${versioned}`].filter(Boolean);
    if (!leaks.length) return [make(id, C, "pass", "No software versions leaked", "The site doesn't announce what it runs on.")];
    return [
      make(id, C, "low", "The site announces its software and version",
        "Telling the world exactly what you run, and which version, helps attackers pick which known weaknesses to try.",
        { fix: "Turn off the X-Powered-By header and hide the version in the Server header (in Next.js: poweredByHeader: false).", details: leaks.join("; ") }),
    ];
  },
};

export const securityChecks: Check[] = [https, hsts, csp, framing, nosniff, referrer, disclosure];


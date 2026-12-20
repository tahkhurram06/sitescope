import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import type { LookupFunction } from "node:net";
import type { Readable } from "node:stream";
import zlib from "node:zlib";
import { AuditError } from "./errors";
import { parseTarget, publicPolicy, type UrlPolicy } from "./url";

export interface FetchResult {
  /** Where we ended up, after any redirects. */
  url: string;
  status: number;
  /** Lower-case names; repeated headers are joined with ", ". */
  headers: Record<string, string>;
  body: string;
  /** The page was longer than we're willing to read. */
  truncated: boolean;
  /** Every address visited on the way, not counting the last. */
  redirects: string[];
  ms: number;
}

export interface FetcherOptions {
  policy?: UrlPolicy;
  /** The most of a page we'll read, after decompressing. */
  maxBytes?: number;
  /** For the whole fetch, redirects included. */
  timeoutMs?: number;
  maxRedirects?: number;
}

export type Fetcher = (
  input: string,
  init?: { maxBytes?: number },
) => Promise<FetchResult>;

const USER_AGENT = "SiteScope/0.1 (free website audit)";
const BLOCKED_CODE = "ESITESCOPE_BLOCKED";
const TEXTUAL = /text\/|html|xml|json|javascript|plain/i;

type Resolver = (
  hostname: string,
  options: dns.LookupAllOptions,
  callback: (err: NodeJS.ErrnoException | null, addresses: dns.LookupAddress[]) => void,
) => void;

const systemResolver: Resolver = (hostname, options, callback) =>
  dns.lookup(hostname, options, callback);

/**
 * The lookup the socket uses to find a host's address. Checking here, rather
 * than before connecting, means the address we checked is the address we
 * connect to, so a name that answers differently the second time (DNS
 * rebinding) can't slip through.
 */
export function guardedLookup(
  policy: UrlPolicy,
  resolve: Resolver = systemResolver,
): LookupFunction {
  return (hostname, options, callback) => {
    resolve(
      hostname,
      { all: true, family: options.family, hints: options.hints },
      (err, found) => {
        if (err) return callback(err, "", 0);
        // One bad address spoils the name: a host with both a public and a
        // private record is a trick, not a website.
        if (!found.length || found.some((a) => !policy.isAllowedAddress(a.address))) {
          return callback(
            Object.assign(new Error("blocked address"), { code: BLOCKED_CODE }),
            "",
            0,
          );
        }
        if (options.all) return callback(null, found);
        return callback(null, found[0].address, found[0].family);
      },
    );
  };
}

function toAuditError(error: unknown): AuditError {
  if (error instanceof AuditError) return error;
  const code = (error as NodeJS.ErrnoException | undefined)?.code ?? "";
  const name = (error as Error | undefined)?.name ?? "";
  if (code === BLOCKED_CODE) {
    return new AuditError(
      "blocked",
      "That address points to a private or internal network, so SiteScope won't connect to it.",
    );
  }
  if (name === "AbortError" || name === "TimeoutError" || code === "ABORT_ERR") {
    return new AuditError("timeout", "The website took too long to respond.");
  }
  if (/CERT|SSL|TLS|ALTNAME|SELF_SIGNED|VERIFY/i.test(code)) {
    return new AuditError("certificate", "The website's HTTPS certificate isn't valid.");
  }
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") {
    return new AuditError("unreachable", "We couldn't find that website. Check the spelling.");
  }
  return new AuditError("unreachable", "We couldn't connect to that website.");
}

interface Hop {
  status: number;
  headers: Record<string, string>;
  location?: string;
  body: string;
  truncated: boolean;
}

function once(
  url: URL,
  policy: UrlPolicy,
  maxBytes: number,
  signal: AbortSignal,
): Promise<Hop> {
  return new Promise((resolve, reject) => {
    const lib = url.protocol === "https:" ? https : http;
    const request = lib.request(
      url,
      {
        method: "GET",
        // A fresh connection each time: nothing is reused between hosts.
        agent: false,
        lookup: guardedLookup(policy),
        signal,
        headers: {
          "user-agent": USER_AGENT,
          accept: "text/html,application/xhtml+xml,text/plain,*/*;q=0.8",
          "accept-encoding": "gzip, deflate, br",
          "accept-language": "en",
        },
      },
      (response) => {
        const headers: Record<string, string> = {};
        for (const [name, value] of Object.entries(response.headers)) {
          if (value !== undefined) headers[name] = Array.isArray(value) ? value.join(", ") : value;
        }
        const status = response.statusCode ?? 0;

        if (status >= 300 && status < 400 && headers.location) {
          response.destroy();
          return resolve({ status, headers, location: headers.location, body: "", truncated: false });
        }
        const type = headers["content-type"];
        if (type && !TEXTUAL.test(type)) {
          response.destroy();
          return resolve({ status, headers, body: "", truncated: false });
        }

        const encoding = (headers["content-encoding"] ?? "").toLowerCase();
        let stream: Readable = response;
        if (encoding === "gzip" || encoding === "x-gzip") stream = response.pipe(zlib.createGunzip());
        else if (encoding === "deflate") stream = response.pipe(zlib.createInflate());
        else if (encoding === "br") stream = response.pipe(zlib.createBrotliDecompress());

        const chunks: Buffer[] = [];
        let size = 0;
        let truncated = false;
        let finished = false;
        const finish = () => {
          if (finished) return;
          finished = true;
          resolve({ status, headers, body: Buffer.concat(chunks).toString("utf8"), truncated });
        };

        stream.on("data", (chunk: Buffer) => {
          if (finished) return;
          size += chunk.length;
          if (size > maxBytes) {
            // Keep what fits and stop reading: a huge page, or a small
            // compressed file that unpacks into gigabytes, ends here.
            chunks.push(chunk.subarray(0, chunk.length - (size - maxBytes)));
            truncated = true;
            finish();
            stream.destroy();
            response.destroy();
          } else {
            chunks.push(chunk);
          }
        });
        stream.on("end", finish);
        stream.on("error", (error) => {
          if (finished) return;
          finished = true;
          reject(
            error.name === "AbortError"
              ? error
              : new AuditError("bad-response", "The website sent a response we couldn't read."),
          );
        });
        response.on("error", (error) => {
          if (finished) return;
          finished = true;
          reject(error);
        });
      },
    );
    request.on("error", reject);
    request.end();
  });
}

/**
 * A fetcher that only talks to what the policy allows: it checks the address
 * and the resolved IP on every redirect, and limits time and size.
 */
export function createFetcher(options: FetcherOptions = {}): Fetcher {
  const {
    policy = publicPolicy,
    maxBytes: defaultMax = 1_500_000,
    timeoutMs = 10_000,
    maxRedirects = 5,
  } = options;

  return async (input, init = {}) => {
    const started = Date.now();
    const maxBytes = init.maxBytes ?? defaultMax;
    const signal = AbortSignal.timeout(timeoutMs);
    const redirects: string[] = [];
    let url = parseTarget(input, policy);

    for (;;) {
      let hop: Hop;
      try {
        hop = await once(url, policy, maxBytes, signal);
      } catch (error) {
        throw toAuditError(error);
      }

      if (hop.location) {
        if (redirects.length >= maxRedirects) {
          throw new AuditError(
            "too-many-redirects",
            "The website sent us round in circles (too many redirects).",
          );
        }
        redirects.push(url.href);
        let next: string;
        try {
          next = new URL(hop.location, url).href;
        } catch {
          throw new AuditError("bad-response", "The website sent an invalid redirect.");
        }
        // The same checks as the first address, on every hop.
        url = parseTarget(next, policy);
        continue;
      }

      return {
        url: url.href,
        status: hop.status,
        headers: hop.headers,
        body: hop.body,
        truncated: hop.truncated,
        redirects,
        ms: Date.now() - started,
      };
    }
  };
}

import { describe, expect, it } from "vitest";
import { AuditError } from "./errors";
import { parseTarget } from "./url";

function code(input: string) {
  try {
    parseTarget(input);
  } catch (error) {
    return error instanceof AuditError ? error.code : "other";
  }
  return "ok";
}

describe("parseTarget", () => {
  it("adds https when there's no scheme", () => {
    expect(parseTarget("example.com").href).toBe("https://example.com/");
    expect(parseTarget("  example.com/pricing  ").href).toBe("https://example.com/pricing");
  });

  it("keeps http and drops the fragment", () => {
    expect(parseTarget("http://example.com/a#top").href).toBe("http://example.com/a");
  });

  it("accepts a public address written as numbers", () => {
    expect(code("http://93.184.216.34/")).toBe("ok");
    expect(code("https://[2606:4700:4700::1111]/")).toBe("ok");
  });

  it.each(["", "   ", "not a url", "https://", "http://exa mple.com"])(
    "rejects %j as not an address",
    (input) => {
      expect(code(input)).toBe("invalid-url");
    },
  );

  it.each([
    "file:///etc/passwd",
    "ftp://example.com/",
    "javascript:alert(1)",
    "data:text/html,hi",
    "gopher://example.com/",
  ])("rejects the non-web address %s", (input) => {
    expect(code(input)).toBe("invalid-url");
  });

  it("rejects addresses with a username or password", () => {
    expect(code("https://user:pass@example.com/")).toBe("invalid-url");
    expect(code("https://user@example.com/")).toBe("invalid-url");
  });

  it("rejects an over-long address", () => {
    expect(code(`example.com/${"a".repeat(2100)}`)).toBe("invalid-url");
  });

  it.each([
    "http://127.0.0.1/",
    "http://localhost/",
    "http://LOCALHOST./",
    "http://app.localhost/",
    "http://169.254.169.254/latest/meta-data/",
    "http://10.0.0.5/",
    "http://192.168.1.1/",
    "http://[::1]/",
    "http://[::ffff:127.0.0.1]/",
    "http://[fe80::1]/",
    "http://0.0.0.0/",
    "http://printer.local/",
    "http://db.internal/",
    "http://intranet/",
    // The URL parser turns these tricks into 127.0.0.1.
    "http://2130706433/",
    "http://0x7f000001/",
    "http://0177.0.0.1/",
    "http://127.1/",
  ])("blocks the internal address %s", (input) => {
    expect(code(input)).toBe("blocked");
  });

  it("only allows the standard ports", () => {
    expect(code("https://example.com:443/")).toBe("ok");
    expect(code("http://example.com:80/")).toBe("ok");
    expect(code("https://example.com:8443/")).toBe("blocked");
    expect(code("http://example.com:22/")).toBe("blocked");
    expect(code("http://example.com:6379/")).toBe("blocked");
  });
});

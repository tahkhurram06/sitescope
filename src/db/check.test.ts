import { describe, expect, it } from "vitest";
import { describeTarget, explainError, scrub, secretsIn } from "./check";

describe("describeTarget", () => {
  it("shows the host and nothing secret", () => {
    const t = describeTarget("postgres://alice:s3cr3t@ep-cool-123.us-east-2.aws.neon.tech/neondb?sslmode=require");
    expect(t).toEqual({ host: "ep-cool-123.us-east-2.aws.neon.tech", local: false, encrypted: true });
    expect(JSON.stringify(t)).not.toMatch(/alice|s3cr3t|neondb/);
  });

  it("includes the port when there is one", () => {
    expect(describeTarget("postgresql://u:p@db.example.com:6543/postgres?sslmode=require")?.host).toBe("db.example.com:6543");
  });

  it("notices a connection that doesn't ask for encryption", () => {
    expect(describeTarget("postgres://u:p@db.example.com/x")?.encrypted).toBe(false);
    expect(describeTarget("postgres://u:p@db.example.com/x?sslmode=disable")?.encrypted).toBe(false);
    expect(describeTarget("postgres://u:p@db.example.com/x?sslmode=prefer")?.encrypted).toBe(false);
    expect(describeTarget("postgres://u:p@db.example.com/x?sslmode=verify-full")?.encrypted).toBe(true);
  });

  it("knows what's local", () => {
    expect(describeTarget("postgres://u:p@localhost:5432/x")?.local).toBe(true);
    expect(describeTarget("postgres://u:p@127.0.0.1/x")?.local).toBe(true);
    expect(describeTarget("postgres://u:p@db.example.com/x")?.local).toBe(false);
  });

  it.each(["", "not a url", "mysql://u:p@host/x", "http://example.com", "postgres://"])("refuses %j", (value) => {
    expect(describeTarget(value)).toBeNull();
  });
});

describe("explainError", () => {
  it.each([
    ["ENOTFOUND", /host name doesn't exist/],
    ["ECONNREFUSED", /Nothing is accepting connections/],
    ["ETIMEDOUT", /timed out/],
    ["28P01", /password was rejected/],
    ["3D000", /database name doesn't exist/],
    ["42501", /isn't allowed to create tables/],
  ])("gives advice for %s", (code, advice) => {
    const error = Object.assign(new Error("something"), { code });
    expect(explainError(error)).toMatch(advice);
  });

  it("suggests encryption when the server insists on it", () => {
    expect(explainError(new Error("SSL/TLS required"))).toMatch(/sslmode=require/);
    expect(explainError(new Error("no pg_hba.conf entry for host, no encryption"))).toMatch(/sslmode=require/);
  });

  it("never prints the password or the connection string, even inside an error message", () => {
    const url = "postgres://alice:p%40ss%2Fw0rd@db.example.com/x";
    const message = `connection to ${url} failed for password p@ss/w0rd (encoded p%40ss%2Fw0rd)`;
    const text = explainError(new Error(message), secretsIn(url));
    expect(text).not.toContain("p@ss/w0rd");
    expect(text).not.toContain("p%40ss%2Fw0rd");
    expect(text).not.toContain(url);
    expect(text).toContain("[hidden]");
  });

  it("copes with things that aren't errors, and clips long messages", () => {
    expect(explainError("just text")).toContain("just text");
    expect(explainError(undefined)).toContain("undefined");
    expect(explainError(new Error("x".repeat(5000))).length).toBeLessThan(500);
  });
});

describe("scrub and secretsIn", () => {
  it("hides every occurrence, ignoring tiny secrets that would mangle the text", () => {
    expect(scrub("a secret and secret again", ["secret"])).toBe("a [hidden] and [hidden] again");
    expect(scrub("abc", ["a"])).toBe("abc");
  });

  it("collects the whole string and the password in both forms", () => {
    expect(secretsIn("postgres://u:p%40ss@h/d")).toEqual(["postgres://u:p%40ss@h/d", "p%40ss", "p@ss"]);
    expect(secretsIn("postgres://u@h/d")).toEqual(["postgres://u@h/d"]);
    expect(secretsIn("garbage")).toEqual(["garbage"]);
  });
});

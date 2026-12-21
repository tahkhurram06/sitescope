import { describe, expect, it } from "vitest";
import { clientId } from "./client";

const h = (map: Record<string, string>) => ({ get: (n: string) => map[n.toLowerCase()] ?? null });
const OPTS = { hops: 1, secret: "s" };

describe("clientId", () => {
  it("is stable for one address and different for another", () => {
    const a = clientId(h({ "x-forwarded-for": "203.0.113.5" }), OPTS);
    expect(a).toBe(clientId(h({ "x-forwarded-for": "203.0.113.5" }), OPTS));
    expect(a).not.toBe(clientId(h({ "x-forwarded-for": "203.0.113.6" }), OPTS));
    expect(a).toMatch(/^[0-9a-f]{24}$/);
  });

  it("never contains the address itself", () => {
    expect(clientId(h({ "x-forwarded-for": "203.0.113.5" }), OPTS)).not.toContain("203");
  });

  it("depends on the secret, so the hash can't be reversed without it", () => {
    const one = clientId(h({ "x-forwarded-for": "203.0.113.5" }), { hops: 1, secret: "one" });
    const two = clientId(h({ "x-forwarded-for": "203.0.113.5" }), { hops: 1, secret: "two" });
    expect(one).not.toBe(two);
  });

  it("can't be dodged by writing your own X-Forwarded-For", () => {
    // A visitor sends "1.1.1.1"; the proxy in front appends the real address.
    const real = clientId(h({ "x-forwarded-for": "198.51.100.7" }), OPTS);
    const spoofed = clientId(h({ "x-forwarded-for": "1.1.1.1, 2.2.2.2, 198.51.100.7" }), OPTS);
    expect(spoofed).toBe(real);
  });

  it("counts back from the end for more than one proxy", () => {
    const id = clientId(h({ "x-forwarded-for": "9.9.9.9, 198.51.100.7, 10.0.0.1" }), { hops: 2, secret: "s" });
    expect(id).toBe(clientId(h({ "x-forwarded-for": "198.51.100.7" }), OPTS));
  });

  it("treats the same IPv6 network as one visitor", () => {
    const a = clientId(h({ "x-forwarded-for": "2606:4700:4700:1::1" }), OPTS);
    const b = clientId(h({ "x-forwarded-for": "2606:4700:4700:1:dead:beef:0:9" }), OPTS);
    expect(a).toBe(b);
  });

  it("handles ports and brackets, and an IPv4 address wrapped in IPv6", () => {
    const plain = clientId(h({ "x-forwarded-for": "203.0.113.5" }), OPTS);
    expect(clientId(h({ "x-forwarded-for": "203.0.113.5:4433" }), OPTS)).toBe(plain);
    expect(clientId(h({ "x-forwarded-for": "::ffff:203.0.113.5" }), OPTS)).toBe(plain);
    expect(clientId(h({ "x-forwarded-for": "[2606:4700::1]:443" }), OPTS)).toBe(
      clientId(h({ "x-forwarded-for": "2606:4700::1" }), OPTS),
    );
  });

  it("falls back to X-Real-IP when there's no X-Forwarded-For", () => {
    expect(clientId(h({ "x-real-ip": "203.0.113.5" }), OPTS)).toBe(clientId(h({ "x-forwarded-for": "203.0.113.5" }), OPTS));
  });

  it("gives everything unusable one shared id, never a crash", () => {
    const unusable: Record<string, string>[] = [{}, { "x-forwarded-for": "" }, { "x-forwarded-for": "not-an-ip" }, { "x-forwarded-for": ",," }, { "x-real-ip": "<script>" }];
    for (const headers of unusable) {
      expect(clientId(h(headers), OPTS)).toBe("unknown");
    }
  });

  it("ignores a nonsense hop count", () => {
    for (const hops of [0, -1, 1.5, NaN]) {
      expect(clientId(h({ "x-forwarded-for": "203.0.113.5" }), { hops, secret: "s" })).toBe(
        clientId(h({ "x-forwarded-for": "203.0.113.5" }), OPTS),
      );
    }
  });
});

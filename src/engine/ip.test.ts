import { describe, expect, it } from "vitest";
import { isPublicIp, networkKey } from "./ip";

describe("isPublicIp", () => {
  it.each([
    "8.8.8.8",
    "1.1.1.1",
    "93.184.216.34",
    "172.15.255.255", // just outside 172.16.0.0/12
    "172.32.0.1",
    "100.63.255.255", // just outside 100.64.0.0/10
    "2606:4700:4700::1111",
    "2001:4860:4860::8888",
  ])("allows the public address %s", (ip) => {
    expect(isPublicIp(ip)).toBe(true);
  });

  it.each([
    ["this network", "0.0.0.0"],
    ["private 10.x", "10.0.0.1"],
    ["private 172.16-31", "172.16.0.1"],
    ["private 172.31", "172.31.255.255"],
    ["private 192.168", "192.168.1.1"],
    ["loopback", "127.0.0.1"],
    ["loopback, odd corner", "127.255.255.254"],
    ["cloud metadata", "169.254.169.254"],
    ["carrier-grade NAT", "100.64.0.1"],
    ["documentation", "192.0.2.1"],
    ["benchmarking", "198.19.255.255"],
    ["multicast", "224.0.0.1"],
    ["broadcast", "255.255.255.255"],
    ["IPv6 unspecified", "::"],
    ["IPv6 loopback", "::1"],
    ["IPv6 link-local", "fe80::1"],
    ["IPv6 unique local", "fc00::1"],
    ["IPv6 unique local, fd", "fd12:3456::1"],
    ["IPv6 multicast", "ff02::1"],
    ["IPv6 documentation", "2001:db8::1"],
    ["IPv6 Teredo", "2001:0:4136:e378:8000:63bf:3fff:fdd2"],
    ["IPv6 6to4 of 127.0.0.1", "2002:7f00:1::"],
    ["IPv4-mapped loopback", "::ffff:127.0.0.1"],
    ["IPv4-mapped loopback, hex", "::ffff:7f00:1"],
    ["IPv4-mapped private", "::ffff:10.0.0.1"],
    ["IPv4-mapped metadata", "::ffff:169.254.169.254"],
    ["NAT64 of loopback", "64:ff9b::7f00:1"],
    ["IPv4-compatible loopback", "::127.0.0.1"],
    ["with a zone id", "fe80::1%eth0"],
  ])("refuses %s (%s)", (_name, ip) => {
    expect(isPublicIp(ip)).toBe(false);
  });

  it("refuses text that isn't an address", () => {
    for (const bad of ["", "localhost", "example.com", "1.2.3", "1.2.3.4.5", "999.1.1.1", "::g", "1::2::3"]) {
      expect(isPublicIp(bad)).toBe(false);
    }
  });

  it("allows an IPv4-mapped address only if the IPv4 one is public", () => {
    expect(isPublicIp("::ffff:8.8.8.8")).toBe(true);
  });
});

describe("networkKey", () => {
  it("keeps an IPv4 address as it is, including when it arrives wrapped in IPv6", () => {
    expect(networkKey("203.0.113.9")).toBe("v4:203.0.113.9");
    expect(networkKey("::ffff:203.0.113.9")).toBe("v4:203.0.113.9");
    expect(networkKey("::ffff:cb00:7109")).toBe("v4:203.0.113.9");
  });

  it("gives every address in one IPv6 /64 the same key, and other networks different ones", () => {
    const a = networkKey("2606:4700:4700:1:aaaa:bbbb:cccc:dddd");
    expect(a).toBe(networkKey("2606:4700:4700:1::1"));
    expect(a).not.toBe(networkKey("2606:4700:4700:2::1"));
    expect(a?.startsWith("v6:")).toBe(true);
  });

  it("returns null for anything that isn't an address", () => {
    for (const bad of ["", "localhost", "1.2.3", "::g", "fe80::1%eth0"]) expect(networkKey(bad)).toBeNull();
  });
});
